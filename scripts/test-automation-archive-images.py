import io
import json
import os
from pathlib import Path
import runpy
import tempfile
import unittest
from hashlib import sha256
from unittest.mock import patch
from PIL import Image

scripts = Path(__file__).resolve().parent
apply = runpy.run_path(str(scripts/"apply-player-portraits.py"))["add"]
reviewed = runpy.run_path(str(scripts/"automation-archive-images.py"))["reviewed_image"]


class ArchiveImageTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        previous = os.getcwd()
        os.chdir(self.temp.name)
        self.addCleanup(os.chdir,previous)
        self.buffer = io.BytesIO()
        Image.new("RGB",(100,120)).save(self.buffer,"WEBP")
        self.raw = self.buffer.getvalue()
        self.digest = sha256(self.raw).hexdigest()
        self.path = Path("assets/collection/manager-portraits/m-a.webp")
        self.path.parent.mkdir(parents=True)
        self.person = {"nameOriginal":"Example Person","born":"1982-11-03"}
        self.candidate = {"name":"Example Person","born":"1982-11-03","sha256":self.digest,
                          "portrait":{"image":"./"+str(self.path)}}

    def test_existing_image_reuse_and_identity_guard(self):
        self.path.write_bytes(self.raw)
        reviewed("m-a",self.person,self.candidate,"a"*40)
        self.assertEqual(self.person["portrait"],self.candidate["portrait"])
        with self.assertRaisesRegex(ValueError,"identity"):
            reviewed("m-a",dict(self.person,born=None),self.candidate,"a"*40)
        self.path.write_bytes(b"bad image")
        with self.assertRaisesRegex(ValueError,"digest"):
            reviewed("m-a",self.person,self.candidate,"a"*40)

    def test_download_failure_and_bad_format_leave_mapping_empty(self):
        with patch.dict(reviewed.__globals__,{"urlopen":unavailable}):
            with self.assertRaises(OSError):
                reviewed("m-a",self.person,self.candidate,"a"*40)
        self.path.write_bytes(b"bad")
        with self.assertRaises(OSError):
            reviewed("m-a",self.person,dict(self.candidate,sha256=sha256(b"bad").hexdigest()),"a"*40)
        self.assertNotIn("portrait",self.person)

    def test_local_promotion_retires_only_matching_external_and_replays(self):
        stage=Path("stage")
        stage.mkdir()
        for directory in ("data/players","assets/collection/portraits","audit"):
            Path(directory).mkdir(parents=True,exist_ok=True)
        def write(path,data):
            Path(path).write_text(json.dumps(data))
        write("data/portraits.json",{})
        write("data/emblems.json",{"photos":{}})
        write("data/players/search.json",[[["p-a","a","A","1980-01-01"]]])
        write("data/players/redirects.json",{})
        write("data/portraits-external.json",{"p-a":{},"p-b":{}})
        (stage/"photo.webp").write_bytes(self.raw)
        write(stage/"portraits.json",{"p-a":{"portrait":{"source":"https://example.org/a"},
              "file":"photo.webp","sha256":self.digest,"identity":{"wikidata":"Q1","birthDate":"1980-01-01","matchedClubs":["a"]}}})
        apply([stage])
        apply([stage])
        self.assertEqual(json.loads(Path("data/portraits-external.json").read_text()),{"p-b":{}})
        self.assertEqual(list(json.loads(Path("data/portraits.json").read_text())),["p-a"])


def unavailable(*args,**kwargs):
    raise OSError("DNS resolution failed")


if __name__=="__main__":
    unittest.main()
