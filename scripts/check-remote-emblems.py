from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from collections import Counter
from sys import argv
from io import BytesIO
from PIL import Image
from lxml import etree
import json
report = json.loads(Path(argv[1]).read_text())
def check(url):
    result=None
    for _ in range(2):
        try:
            req=Request(url,headers={'User-Agent':'FootballArchive/2.0.2 (github.com/wjdduddlf112/footballarch)'})
            with urlopen(req,timeout=8) as response:
                data=response.read(6_000_000)
                result={'status':response.status,'httpOk':True,'decoded':False}
                try:
                    if response.headers.get_content_type()=='image/svg+xml' or data.lstrip().startswith(b'<svg'):
                        root=etree.fromstring(data,etree.XMLParser(resolve_entities=False,no_network=True))
                        result['decoded']=etree.QName(root).localname=='svg'
                    else:
                        image=Image.open(BytesIO(data)); image.load()
                        result['decoded']=image.width>0 and image.height>0
                except (ValueError, OSError, etree.XMLSyntaxError):
                    pass
                if result['decoded']:return url,result
        except (OSError,ValueError) as error:
            result={'status':error.code if isinstance(error,HTTPError) else None,'httpOk':False,'decoded':False,'error':error.__class__.__name__}
    return url,result
with ThreadPoolExecutor(max_workers=12) as pool:
    out=dict(pool.map(check,report['remoteUrls']))
print(Counter((x['status'],x['decoded']) for x in out.values()))
Path(argv[2]).write_text(json.dumps(out, indent=2) + '\n')
