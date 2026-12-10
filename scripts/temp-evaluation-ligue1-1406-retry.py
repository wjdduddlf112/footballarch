import json, re, subprocess, pathlib, unicodedata, collections, copy, gzip, sys
from pathlib import Path

BASE = "a5b03e9a7eeec40d48f183804e9bf09e2e28c6e5"
SOURCE_BASE = "f47b49b77d0e8bfaced8838111db5287b1b4d08a"
BRANCH = "apply/evaluation-batch-20261210-1415-all-ligue1"
ROOT = "https://github.com/wjdduddlf112/footballarch"
SPECS = {"2008-09":["105e3153c276bd8173bef78fa6b503bba28c0ee0","361be6a4cbb4e2221bff462950d7709d58601967",93,0,1,5,"4-4-2"],"2009-10":["3e9c035a9d458916e011709a5c74dd1ef45f2dcd","9dfb08803da55ebff124764b1fbe17ceb21da316",107,1,0,6,"4-4-2"],"2010-11":["284faff36dbc05bbf429012844747d1ab04283cc","4a67f8123aa561e79db751ced81e572242a8f61d",115,0,2,6,"4-2-3-1"],"2011-12":["74f7de70c294347fc688984502cd8de70f1d37ca","1620fd0cee926849fd788c3a8a044d9b59c12a5d",115,3,1,7,"4-2-3-1"],"2012-13":["328ae476df3d0f5bfcb46a488549d803be203154","452f476b096f48d5f9a0c7099b9175f3c7ce4954",115,1,0,6,"4-2-3-1"],"2013-14":["eeafcda56351428777de07f7c754e010484021a8","eef2392a6d34f247c598dba84e4d704e29954648",117,4,0,6,"4-3-3"],"2014-15":["b9e0561bf2b0393d90fdc376e1347d59406bae77","d8a3a882b0344c941b0ac667948d1ccfff313f7a",111,1,3,6,"4-3-1-2"],"2015-16":["83386cea9b2d97c56ecb79aa3b3d5950cf4f38cd","07ee4ec22ecede19848b23e89a940d32f81a6045",119,3,1,8,"4-2-3-1"],"2016-17":["59a96d79cf9e89b0f371630b31674b5ab372e86a","43c2bc13661603ac8105d2544368357ac38de233",117,1,1,6,"4-3-3"]}
SPECS.update({"2017-18":["5a7b1ac2be09c0bb807e7c076a0c88e9fde843c7","4ce0dddc1510379d8d4736ba8ffba15ff2da02c7",111,1,0,8,"4-2-3-1"],"2018-19":["ba89fdbfb471b4f4be2063a6ab1b9754bac5295d","d8e398c7122d2fd12822a0507c3043c224755ef3",110,0,0,7,"4-2-3-1"],"2019-20":["ab8b35309e7a4a2f0f624b9583f8f87b78d1a9ff","9443d465a39bad0fee12baeffa6adccb7debcf6b",104,1,1,6,"4-2-3-1"],"2020-21":["584cd96b5975a803783a69e747d539171e150169","fbc4a65083f05f695e92bad7b42866ba495120ac",116,3,0,9,"4-4-2"],"2021-22":["e94fa20203ba1d0c4436b3399fb90c2af1088c55","0d76e3bbdedd9194be136611548381df28928fb5",111,1,0,7,"4-2-3-1"],"2022-23":["5daddb5df548f9ae00d88bbd43ff59b036f1d1a4","41bef6f8c2f20495ab8af950720dd781f3045e74",114,3,0,6,"4-2-3-1"],"2023-24":["4e0af1f7774f81cbe624601d76fc9f797cae3222","039047272106c627729f487f8d1fa1039cfbf49c",128,2,0,7,"4-3-3"],"2024-25":["046b25d3b8995cce6e1f9f48ff6446513805255d","a0160c1cedcc6856af94647ea7e99b8d20656e4c",131,5,2,7,"4-2-3-1"],"2025-26":["723612771fe88b30b68af53d364801f138312b43","cb61f3760c97100ecb55e568ec4db6e84b69676c",135,2,0,10,"4-2-3-1"]})
SOURCE_BASES = {"2017-18":"f47b49b77d0e8bfaced8838111db5287b1b4d08a","2018-19":"a5b03e9a7eeec40d48f183804e9bf09e2e28c6e5","2019-20":"a5b03e9a7eeec40d48f183804e9bf09e2e28c6e5","2021-22":"a5b03e9a7eeec40d48f183804e9bf09e2e28c6e5","2020-21":"a5b03e9a7eeec40d48f183804e9bf09e2e28c6e5","2023-24":"a5b03e9a7eeec40d48f183804e9bf09e2e28c6e5","2024-25":"a5b03e9a7eeec40d48f183804e9bf09e2e28c6e5","2025-26":"a5b03e9a7eeec40d48f183804e9bf09e2e28c6e5","2022-23":"a5b03e9a7eeec40d48f183804e9bf09e2e28c6e5"}
PINNED_BRANCHES = [["archive-eval/bundesliga-1999-00","21a906bb9fd9598f074d2040ee1906644ab5667d"],["archive-eval/bundesliga-2000-01","3e504ced6cda46890177f7b0a266fab45fc5d52b"],["archive-eval/bundesliga-2001-02","2282ccf53d26aae8dce91f685a59a2078955ba57"],["archive-eval/bundesliga-2002-03","f7cd9ff2ec889d8998a8f0ec1ba03109a35d0678"],["archive-eval/bundesliga-2003-04","1baebf8871fa4557aed5f6a9005ce781d866f795"],["archive-eval/bundesliga-2004-05","de459aeda3a815b77a2971810fbb78ea998010b1"],["archive-eval/bundesliga-2005-06","94568d920b4aecd3c14d337d0050161821fc0861"],["archive-eval/bundesliga-2006-07","e4a7d817ac984dbbfa58a5f51bfe497ac5edc762"],["archive-eval/bundesliga-2007-08","8d486bfeb9b45cecb6dcf0ffcf30ff7f05417c19"],["archive-eval/bundesliga-2008-09","985b060756e1cc8e2a925f60c8f1afed3e0890eb"],["archive-eval/bundesliga-2009-10","d406db717bbad45ef9009d6eec445b8c41a89ede"],["archive-eval/bundesliga-2010-11","d39a8ec141f2f44763190c6d4acca99e306e0e3b"],["archive-eval/bundesliga-2011-12","f45383336ba4a675d61fc37ed504c82b47326f79"],["archive-eval/bundesliga-2012-13","baa1f548f0830b896d45d0024d5127901274a9ec"],["archive-eval/bundesliga-2013-14","8cac81fd9cf0e9a7609911d11dd22b358c0f337e"],["archive-eval/bundesliga-2014-15","5ac67e8f3e06460c9c6e0b88d54d9b42c6e385f9"],["archive-eval/bundesliga-2015-16","1d19724c04f83ccc1b52a8b99b6031e26d736533"],["archive-eval/bundesliga-2016-17","ec2d721109c5a43b7ae60629890b6f8675bfbc4d"],["archive-eval/bundesliga-2017-18","f3767c815b2d69a931a7421cbc3b72886de6fd88"],["archive-eval/bundesliga-2018-19","b52c3148cd3f4546944a4a6d47482cf827a19148"],["archive-eval/bundesliga-2019-20","758b778c5d834132a539e77936edbe5f8eac726e"],["archive-eval/bundesliga-2020-21","501dc68736039a9f173d15ecdd078adab9d2336d"],["archive-eval/bundesliga-2021-22","41b3f3f56f30e24e088c54a1b510e30bab3605aa"],["archive-eval/bundesliga-2022-23","dc0e4e2aa06d8ee1258ef28277c47723e45386a4"],["archive-eval/bundesliga-2023-24","ba15402c31ef934b4812bef6c4e952cb4d3e5fab"],["archive-eval/bundesliga-2024-25","3987a524ebbcccd77e8e956b345bd25a422e7a7b"],["archive-eval/bundesliga-2025-26","4a4c34f4c092e6d6158c3956cb3f7c608b0e7702"],["archive-eval/laliga-1999-00","ed04a0a097b7cf9ad8025c2aab44977d7314ba5b"],["archive-eval/laliga-2000-01","72c905d09a81f6675c5d637c32402bc22a0f9279"],["archive-eval/laliga-2001-02","48f862b21b3c18c6362c51bb7ee0094275a12705"],["archive-eval/laliga-2002-03","3c8875a77a09a38f16286f659ee5805a0c7be676"],["archive-eval/laliga-2003-04","7f6cdcac3436c43b0921bfceca33e66a97ac684f"],["archive-eval/laliga-2004-05","45094955e0658876bcf0c54c4525e860b37406f7"],["archive-eval/laliga-2005-06","d7326a16f52ac07834cb6a233c6e5fe609c7e131"],["archive-eval/laliga-2006-07","1d666e6885ec0f37d6f94eb5301a41e73cc3f82d"],["archive-eval/laliga-2007-08","d38f8b9b1cf5edba1135cf3e78ad7685f060b4e1"],["archive-eval/laliga-2008-09","a5c18cf407f1b81299848952c6cdcd43682c9c63"],["archive-eval/laliga-2009-10","e50fbd46037fc41aa3f3ef6aa15dbd73334025c3"],["archive-eval/laliga-2010-11","9eb3f5f964e42e3affafd4b48b058faef54a0b9d"],["archive-eval/laliga-2011-12","dbf8fdad05d06c427334a71a751c1304cb0dfbf4"],["archive-eval/laliga-2012-13","ed0bbe9d22bbccbfd1f49db2191c93021f984764"],["archive-eval/laliga-2013-14","67a5f2340375f45fdaa897c8f22407d9645ce0d3"],["archive-eval/laliga-2014-15","777a5c979bd9ad72ba1267e26f97b760591784de"],["archive-eval/laliga-2015-16","e49e1756df5d608ffd3d7b7d58d13e9152b4aa1c"],["archive-eval/laliga-2016-17","5a4c25ad7700afcf1d55309b07b6f54859c11ec2"],["archive-eval/laliga-2017-18","c057b830bffe31501d017f5345d4fd2eae8538ae"],["archive-eval/laliga-2018-19","f325f913f9ea9955c1ae29dcb40dd1f19c44ac18"],["archive-eval/laliga-2019-20","77d73a224e4107a84e315cd27f86512c07886e85"],["archive-eval/laliga-2020-21","beb4fdd7c1312b2a9e00b2187bc18f4436409144"],["archive-eval/laliga-2021-22","256c75ad330dad4b5075df3ae88d8ed79543e279"],["archive-eval/laliga-2022-23","d167a48ae66375528dc46eaa1b4d36ba8d5adeab"],["archive-eval/laliga-2023-24","1a737efbbc01635faa98acb2f89191050824019d"],["archive-eval/laliga-2024-25","e4b59ab64e26cddd4feff97fb21317822473258a"],["archive-eval/laliga-2025-26","a456017895e7fb560226e4ceb6b188aecb483f11"],["archive-eval/ligue1-1999-00","050a38e7f9b87ff6d7b89467efbb849a82514e02"],["archive-eval/ligue1-2000-01","ce9c94cb7a246d81cf2f5c4d3791d34c8df9a8ea"],["archive-eval/ligue1-2001-02","6ea47ed8ea8212f1cb85bf68d5a15ab21df2cc45"],["archive-eval/ligue1-2002-03","c87eb9ccc7c3b15396ea70229e83b64eb99798d8"],["archive-eval/ligue1-2003-04","fc07f9c67d30038f245d931ecc01472b6b4519b6"],["archive-eval/ligue1-2004-05","a8da6deb54b74e0cdbc12d8c263f574cf2a120d0"],["archive-eval/ligue1-2005-06","56f6b1201747e226047e05353a499c0ffcf6a241"],["archive-eval/ligue1-2006-07","a99f5d1763cf05fa7942d334059289a12e09c103"],["archive-eval/ligue1-2007-08","ae2774484d82b02c41899308a8ffe8311c4d2028"],["archive-eval/ligue1-2008-09","105e3153c276bd8173bef78fa6b503bba28c0ee0"],["archive-eval/ligue1-2009-10","3e9c035a9d458916e011709a5c74dd1ef45f2dcd"],["archive-eval/ligue1-2010-11","284faff36dbc05bbf429012844747d1ab04283cc"],["archive-eval/ligue1-2011-12","74f7de70c294347fc688984502cd8de70f1d37ca"],["archive-eval/ligue1-2012-13","328ae476df3d0f5bfcb46a488549d803be203154"],["archive-eval/ligue1-2013-14","eeafcda56351428777de07f7c754e010484021a8"],["archive-eval/ligue1-2014-15","b9e0561bf2b0393d90fdc376e1347d59406bae77"],["archive-eval/ligue1-2015-16","83386cea9b2d97c56ecb79aa3b3d5950cf4f38cd"],["archive-eval/ligue1-2016-17","59a96d79cf9e89b0f371630b31674b5ab372e86a"],["archive-eval/ligue1-2017-18","5a7b1ac2be09c0bb807e7c076a0c88e9fde843c7"],["archive-eval/ligue1-2018-19","ba89fdbfb471b4f4be2063a6ab1b9754bac5295d"],["archive-eval/ligue1-2019-20","ab8b35309e7a4a2f0f624b9583f8f87b78d1a9ff"],["archive-eval/ligue1-2020-21","584cd96b5975a803783a69e747d539171e150169"],["archive-eval/ligue1-2021-22","e94fa20203ba1d0c4436b3399fb90c2af1088c55"],["archive-eval/ligue1-2022-23","5daddb5df548f9ae00d88bbd43ff59b036f1d1a4"],["archive-eval/ligue1-2023-24","4e0af1f7774f81cbe624601d76fc9f797cae3222"],["archive-eval/ligue1-2024-25","046b25d3b8995cce6e1f9f48ff6446513805255d"],["archive-eval/ligue1-2025-26","723612771fe88b30b68af53d364801f138312b43"],["archive-eval/premierleague-1999-00","8453f7798f2344020b0b83a2adca7ec471745623"],["archive-eval/premierleague-2000-01","8aedccd7faf230309da551a6e3d67c4219a2dd2d"],["archive-eval/premierleague-2001-02","d727ba98e18c6498328d56b958818c3531d954ab"],["archive-eval/premierleague-2002-03","4734119501fa8d8c382a705dc867281ecd4f3d98"],["archive-eval/premierleague-2003-04","da9ee6998cd8a03e0ea05f74f3f192cac0b6c473"],["archive-eval/premierleague-2004-05","d8a6c6171263bb0516789944ac6cee916ca892ff"],["archive-eval/premierleague-2005-06","b58aa66bfb70033fc32bf0c2fd1bb6e4748fbe5e"],["archive-eval/premierleague-2006-07","df634bd21829d989c341b9f413389888dda0d45b"],["archive-eval/premierleague-2008-09","bdc7f986cdb35f81e1406830350556ffa7379741"],["archive-eval/premierleague-2009-10","59b87a6dca27af9ed472b0c3071b66f0a2505022"],["archive-eval/premierleague-2010-11","dbc998a04fe28bbb861484d62798edf9ba3c5df0"],["archive-eval/premierleague-2011-12","e9abe49303cdb5b073eb9776d946408cd0e619c0"],["archive-eval/premierleague-2012-13","0dafbf29754521c5fb5288af05237ef831600220"],["archive-eval/premierleague-2013-14","343d76e1f0c84dc716fe9a86ab19be691acf7cad"],["archive-eval/premierleague-2014-15","71fd41974d33d20351548984662848e953d81cb0"],["archive-eval/premierleague-2015-16","54f675f11201a65c239cf5cda61e9ab46ea57ca0"],["archive-eval/premierleague-2016-17","02f113ea2c4552778c7f0053f0b09628dd853531"],["archive-eval/premierleague-2017-18","c6c497776b3c4900b5b62cd0a3f0634bbbc7abf0"],["archive-eval/premierleague-2018-19","4837232d6e80d098c480d4f36594a3f4d7e7d1c1"],["archive-eval/premierleague-2019-20","b209a7c2519f2e1a7bb140d669552032b5e6c07a"],["archive-eval/premierleague-2020-21","7a0141282d9b676a0ee73c031b37837595a591b9"],["archive-eval/premierleague-2021-22","2f5bfb2814a2a3eab61f8f2813d3d23cfda5b1c0"],["archive-eval/premierleague-2022-23","0971735cdd273dd570bf8cb25ce602907b70ae0b"],["archive-eval/premierleague-2023-24","ea55645692e2bf5c48093a8729f601fbdd570a3c"],["archive-eval/premierleague-2024-25","bc75bcd790a1863ae686d4c71dde45b23afb8838"],["archive-eval/premierleague-2025-26","aa7734b70bec058240a0a4cb0c1eb3f53f9c6e47"],["archive-eval/seriea-1999-00","b5475e5c57fd2c85a8ec637116de9404a8a49f07"],["archive-eval/seriea-2000-01","ba0dd7a7244ec532d6a17c31c4df6b193416d43e"],["archive-eval/seriea-2001-02","2cdc6fcc67f6ec48dc06457fa961885cc4f513a2"],["archive-eval/seriea-2002-03","995fb1a690be59c4273ab348e06ec248f617e1ec"],["archive-eval/seriea-2003-04","143a7f30cc13414569ff30056e592e6d1a0200f6"],["archive-eval/seriea-2004-05","8027f05a3c71201b9b9fec6e48b1dc5e77c1cb28"],["archive-eval/seriea-2005-06","8c43fbbe188b6d2da6de4a5482e8b1b4eb16f784"],["archive-eval/seriea-2006-07","93c63fb00cb0c9b68013ac9ab516413ab2250978"],["archive-eval/seriea-2007-08","f635aa0c0a37e09db0b4727379c609f92e96d337"],["archive-eval/seriea-2008-09","6f97152d60c160ae4498b8ef36ab56c8506f40d8"],["archive-eval/seriea-2009-10","fc46c62c764f0515a1f24979d03d45e6c91f63f9"],["archive-eval/seriea-2010-11","a21179dbdd7a78f8ac13b3e3405ce240696e56c2"],["archive-eval/seriea-2011-12","468cd2bafd5c800db294d7857cfee1b832aae941"],["archive-eval/seriea-2012-13","260a08c97c33051ef6ea127014085c816580d094"],["archive-eval/seriea-2013-14","84a812e4df9cd321a07941561cd48253e1553267"],["archive-eval/seriea-2014-15","1c65ee0138bf3aa9affb6c99926389892e1c346c"],["archive-eval/seriea-2015-16","c8d9189abe98dd65dcdd62df458c52916d88a72c"],["archive-eval/seriea-2016-17","3a5bfac0b0b91f5209f465050a7d940266b75473"],["archive-eval/seriea-2017-18","dee31171f83101d91fdf79a16e65c3e841fc5b2b"],["archive-eval/seriea-2018-19","b9050ff968878304f37e04b62b0ba16bd252f341"],["archive-eval/seriea-2019-20","dafb37c6ddef7fb08d026869d0e3b01b11bdadbf"],["archive-eval/seriea-2020-21","47f681bc75195e38de241fbd71561f890135369f"],["archive-eval/seriea-2021-22","dc3c2a06107b69821d10828cc588fbdcb4834661"],["archive-eval/seriea-2022-23","1d19510abbd72694a5b7eb257d4806f035c42a51"],["archive-eval/seriea-2023-24","605ae280e9ee05483cfd9918e69ddadc17b2c80d"],["archive-eval/seriea-2024-25","7655622ba6493d27640efd837c4e6120fb3f3199"],["archive-eval/seriea-2025-26","4b635d86ce80a7223581d34a5b17788ea1128be3"],["archive-eval/ucl-2000-01","a5b03e9a7eeec40d48f183804e9bf09e2e28c6e5"],["archive-eval/uecl-2021-22","39ca68d69e2a78e49e73fff408a89ef8d8ce5750"],["archive-eval/uecl-2022-23","b04f3cb050868fa1bc752605fb8d2fcb27e6fd0f"],["archive-eval/uecl-2023-24","0caf4b675734ff2bd625016f0e6579b58616b74c"],["archive-eval/uecl-2024-25","b37233237b6255078dcea7c32743177af3e61a9e"],["archive-eval/uecl-2025-26","d1354213f2d1dae4cc78568f8833bf43b1b6603b"],["archive-eval/worldcup-2026","ec1e1a1d1700ef23712334a5d51820175fc21934"]]
TIERS = "S A+ A A- B+ B B- C+ C C- D".split()
TOP = set(TIERS[:4])
POSITIONS = set("GK CB LB RB DM CM CAM LW RW ST".split())
SLOTS = dict(LWB="LB", RWB="RB", ST1="ST", ST2="ST", LST="ST", RST="ST", SS="ST", CCB="CB", LCB="CB", RCB="CB", LCM="CM", RCM="CM", LDM="DM", RDM="CM", LAM="LW", RAM="RW", LM="LW", RM="RW", LS="ST", RS="ST", **{k:k for k in POSITIONS})
SLOTS.update({"CB-left":"CB","CB-right":"CB","ST-left":"ST","ST-right":"ST","ST-L":"ST","ST-R":"ST","CB-R":"CB","CB-C":"CB","CB-L":"CB","CM-R":"CM","CM-L":"CM"})
ASS = Path("data/manager-assessments.json")
WORLD = Path("data/world-index.json")
RAT = Path("data/world-candidate-ratings.json.gz")
MASTER = json.loads(Path("data/player-master.json").read_text())
MM = json.loads(Path("data/manager-master.json").read_text())
REPORT = {}

def cmd(*args, check=True):
 p=subprocess.run(args, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
 if check and p.returncode: raise RuntimeError("command failed: " + " ".join(args) + "\n" + p.stdout[-5000:])
 return p
def read(p): return json.loads(Path(p).read_text())
def write(p,d):
 p=Path(p); p.parent.mkdir(parents=True,exist_ok=True)
 p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+"\n")
def norm(s): return ''.join(c.lower() for c in unicodedata.normalize("NFKD",str(s or "")) if c.isalnum() and not unicodedata.combining(c))
def check(v,msg):
 if not v: raise ValueError(msg)
def unique(rows,key):
 out={}
 for row in rows:
  k=key(row)
  if k in out: check(out[k]==row,"conflicting duplicate: "+str(k))
  out[k]=row
 return out
def source(season,spec):
 global SOURCE_BASE
 SOURCE_BASE=SOURCE_BASES.get(season,"f47b49b77d0e8bfaced8838111db5287b1b4d08a")
 sha,blob,*_=spec; eid="ligue1-"+season; path="audit/evaluation-inbox/"+eid+".json"
 pass
 check(cmd("git","rev-parse",sha+":"+path).stdout.strip()==blob,"pinned blob mismatch")
 j=json.loads(cmd("git","show",sha+":"+path).stdout)
 check(j.get("schema")=="football-archive-evaluation-v1" and j.get("competition")=="ligue1" and j.get("season")==season and j.get("status")=="COMPLETE" and j.get("baseCommitSha")==SOURCE_BASE,"source schema, scope, status or baseline mismatch")
 p=j["patch"];check(p.splitlines()[0].strip()=="STATUS: COMPLETE","inner status mismatch")
 return p,path,ROOT+"/blob/"+sha+"/"+path
def objects(p):
 dec=json.JSONDecoder()
 for m in re.finditer(r'\{',p):
  try: v,_=dec.raw_decode(p[m.start():])
  except json.JSONDecodeError: continue
  if isinstance(v,dict): yield v
def cols(line): return [x.strip() for x in line.strip().strip("|").split("|")]
def parse_players(p,season,count):
 rows=[]
 for line in p.splitlines():
  a=cols(line)
  pid=name=club=pos=tier=rank=role=None
  if len(a)>=5 and a[0] in POSITIONS and a[1].isdigit() and a[2] in TIERS and a[3].startswith("ligue1-"):
   pos,rank,tier,pid,name=a[:5];club=None;role=a[5] if len(a)>5 and a[5] in ("starter","backup","reserve","rotation") else None
  elif len(a)>=5 and a[0] in POSITIONS and a[1].isdigit() and a[2].startswith("ligue1-") and a[4] in TIERS:
   pos,rank,pid,name,tier=a[:5]
  elif len(a)>=5 and a[0] in POSITIONS and a[1].startswith("ligue1-") and a[3] in TIERS and a[4].isdigit():
   pos,pid,name,tier,rank=a[:5]
  elif len(a)>=6 and a[0].startswith("ligue1-") and a[3] in POSITIONS and a[4] in TIERS and a[5].isdigit():
   pid,name,club,pos,tier,rank=a[:6];role=a[6] if len(a)>6 and a[6] in ("starter","backup","rotation") else None
  elif len(a)>=5 and a[0].startswith("ligue1-") and a[2] in POSITIONS and a[3] in TIERS and a[4].isdigit():
   pid,name,pos,tier,rank=a[:5];role=a[5] if len(a)>5 and a[5] in ("starter","backup","rotation") else None
  elif len(a)>=4 and a[0].startswith("ligue1-") and a[1] in POSITIONS and a[2] in TIERS and a[3].isdigit():
   pid,pos,tier,rank=a[:4];role=a[4] if len(a)>4 and a[4] in ("starter","backup","reserve","rotation") else None;name=None
  elif season in ("2014-15","2015-16") and len(a)>=3 and a[0].startswith("ligue1-"):
   matches=[re.search(r'(?:->|→)\s*([A-Z]{2,3})/([SABCD][+-]?)/(\d+)',v) for v in a[2:4]]
   v=next((x for x in matches if x),None)
   if v:
    pid,name=a[:2];pos,tier,rank=v.groups()
    if season=="2014-15":club=a[2]
  if pid and re.fullmatch(r"ligue1-[\w-]+",pid) and pos in POSITIONS and tier in TIERS and rank.isdigit():
   rows.append(dict(id=pid,name=name,club=club,position=pos,tier=tier,rank=int(rank),role=role))
  if len(rows)==count: break
 rows=unique(rows,lambda x:x["id"])
 check(len(rows)==count,"final player list count: "+str(len(rows))+" expected "+str(count))
 for pos in POSITIONS:
  a=sorted((x for x in rows.values() if x["position"]==pos),key=lambda x:x["rank"])
  check([x["rank"] for x in a]==list(range(1,len(a)+1)),"rank gap "+pos)
  check([TIERS.index(x["tier"]) for x in a]==sorted(TIERS.index(x["tier"]) for x in a),"tier order "+pos)
 return rows
def parse_xi(p,players):
 season=next(iter(players)).split("-")[1]+"-"+next(iter(players)).split("-")[2]
 if int(season[:4])>=2017:
  lines=p.splitlines()
  start=next(i for i,l in enumerate(lines) if re.search(r'(?:best\s*xi|대표 포메이션)',l,re.I) and (l.startswith("[") or re.match(r'^(?:representative formation|대표 포메이션|BEST XI)',l,re.I)) and not l.startswith("[전체"))
  p="\n".join(lines[start:])
  if season=="2024-25":
   rows=[(o.get("tacticalSlot"),o["playerId"]) for o in objects(p) if o.get("playerId") in players and o.get("tacticalSlot") in SLOTS]
   check(len(rows)==11 and len(set(pid for _,pid in rows))==11,"exact XI JSON")
   return rows
 rows=[]
 for o in objects(p):
  if o.get("playerId") in players and o.get("position") in SLOTS:
   rows.append((o["position"],o["playerId"]))
 if len(rows)==11 and len(set(pid for _,pid in rows))==11:return rows
 rows=[]
 for line in p.splitlines():
  if re.search(r'best\s*xi',line,re.I) and '[{' in line:
   try: arr=json.JSONDecoder().raw_decode(line[line.index('[{'):])[0]
   except json.JSONDecodeError: continue
   if isinstance(arr,list) and len(arr)==11 and all(x.get("playerId") in players and x.get("position") in SLOTS for x in arr):
    return [(x["position"],x["playerId"]) for x in arr]
  a=cols(line);slot=re.sub(r"^\d+\.\s*","",a[0])
  if len(a)>=2 and slot in SLOTS and a[1] in players: rows.append((slot,a[1]))
  if len(rows)==11: break
 check(len(rows)==11 and len(set(pid for _,pid in rows))==11,"XI count or duplicate "+str(rows))
 return rows

def parse_managers(p,season,count):
 rows=[]
 if season in ("2011-12","2016-17","2024-25"):
  for o in objects(p):
   if o.get("id","").startswith("m-") and o.get("team") and o.get("tier") in TIERS and isinstance(o.get("rank"),int) and isinstance(o.get("bestManager"),bool):
    rows.append({k:o[k] for k in ("id","team","tier","rank","reason","bestManager","tactic","matches") if k in o})
 else:
  for line in p.splitlines():
   a=cols(line);mid=team=tier=rank=None;reason=""
   if season in ("2017-18","2019-20","2018-19","2022-23") and len(a)>=6 and a[0].startswith("m-") and a[3] in TIERS and a[4].isdigit():
    mid=a[0];team=a[2] if season in ("2017-18","2019-20") else a[1];tier,rank=a[3:5];reason=a[-1]
   elif season=="2020-21" and len(a)>=8 and a[0].isdigit() and a[1] in TIERS and a[2].startswith("m-"):
    rank,tier,mid=a[:3];team=a[4];reason=a[-1]
   elif season=="2021-22" and len(a)>=7 and a[0].startswith("m-") and a[4] in TIERS and a[5].isdigit():
    mid,team,tier,rank=a[0],a[2],a[4],a[5];reason=a[-1]
   elif season=="2023-24" and len(a)>=10 and a[0].startswith("m-") and a[3].startswith("rank=") and a[4].startswith("tier="):
    mid,team,rank,tier=a[0],a[2],a[3].split("=")[1],a[4].split("=")[1];reason=a[-1]
   elif season=="2025-26" and len(a)>=7 and a[0].startswith("m-") and a[2] in TIERS and a[3].isdigit():
    mid,team,tier,rank=a[:4];reason=a[-1]
   elif season in ("2008-09","2009-10") and len(a)>=7 and a[0].startswith("m-") and a[3] in TIERS and a[4].isdigit():
    mid=a[0];team=a[1] if season=="2008-09" else a[2];tier,rank=a[3:5];reason=a[-1]
   elif season in ("2010-11","2012-13","2015-16") and len(a)>=5 and a[0].startswith("m-"):
    v=re.search(r'(?:->|→)\s*([SABCD][+-]?)/(\d+)',a[3])
    if v:mid=a[0];team=a[2] if season=="2015-16" else a[1];tier,rank=v.groups();reason=a[-1]
   elif season=="2013-14" and len(a)>=8 and a[0].startswith("m-") and a[4] in TIERS and a[5].isdigit():
    mid,team,tier,rank=a[0],a[2],a[4],a[5];reason=a[-1]
   elif season=="2014-15" and len(a)>=7 and a[1].startswith("m-") and a[3].isdigit() and a[4] in TIERS:
    mid,team,rank,tier=a[1:5];reason=a[-1]
   if mid and tier in TIERS and str(rank).isdigit():
    rows.append(dict(id=mid,team=team,tier=tier,rank=int(rank),reason=reason,bestManager=int(rank)==1))
   if len(rows)==count:break
 rows=list(unique(rows,lambda x:(x["team"],x["id"])).values());rows.sort(key=lambda x:x["rank"])
 check(len(rows)==count and [x["rank"] for x in rows]==list(range(1,count+1)),"manager list incomplete/rank mismatch "+str(len(rows)))
 check([TIERS.index(x["tier"]) for x in rows]==sorted(TIERS.index(x["tier"]) for x in rows),"manager tier inversion")
 check([x["bestManager"] for x in rows]==[True]+[False]*(count-1),"best manager mismatch")
 return rows

def profiles():
 return {k:v for f in Path("data/players/profiles").glob("*.json") for k,v in read(f).items()}
def profile_names(profs):
 d=collections.defaultdict(set)
 for pid,p in profs.items():
  for name in [p.get("nameOriginal"),p.get("nameKo"),*p.get("aliases",[])]:
   if norm(name): d[norm(name)].add(pid)
 return d
def sync_world(season,old,players,profs,src):
 eid="ligue1-"+season; w=read(WORLD)
 ratings=json.loads(gzip.decompress(RAT.read_bytes()))
 before={x["id"] for x in old if x.get("tier") in TOP or x.get("tier")=="A0"}; now={x["id"] for x in players if x["tier"] in TOP}
 by_source={}
 for pid,profile in profs.items():
  for rec in profile.get("records",[]):
   if rec.get("competition")=="ligue1" and rec.get("season")==season:
    check(rec["sourceId"] not in by_source,"duplicate generated source profile "+rec["sourceId"])
    by_source[rec["sourceId"]]=pid
 check(set(by_source)>=set(x["id"] for x in players),"derived player directory missing active source")
 names=profile_names(profs)
 redirects=read("data/players/redirects.json")
 rated=collections.defaultdict(set)
 for rid,*_ in ratings["seasons"][season]:
  pid=w.get("playerAliases",{}).get(rid,{}).get("playerId",rid)
  if pid not in profs: pid=redirects.get(rid)
  if pid not in profs:
   person=ratings["players"].get(rid,[])
   born=ratings.get("identityEvidence",{}).get(rid,{}).get("born") or (person[2] if len(person)>2 else None)
   name=person[1] if len(person)>1 else None
   hits=[k for k in names[norm(name)] if profs[k].get("born")==born]
   pid=hits[0] if len(hits)==1 else None
  if pid in profs: rated[pid].add(rid)
 linked=[];pending=[];removed=[];eligible=[]
 for x in players:
  if x["id"] not in now and x["id"] not in before: continue
  row=dict(sourceId=x["id"],nameOriginal=x.get("nameOriginal") or x["name"],born=x.get("born"),club=x["club"],position=x["position"],competitionTier=x["tier"],competitionRank=x["rank"],qualified=x["id"] in now)
  if x["id"] not in now: removed.append(row);continue
  pid=by_source[x["id"]];rids=rated.get(pid,set())
  row["newlyEligible"]=x["id"] not in before
  if len(rids)==1:
   row.update(worldId=next(iter(rids)),status="linked_existing_world_rating_unchanged");linked.append(row)
  else:
   row["status"]="pending_world_identity_or_rating_review";pending.append(row)
  eligible.append(dict(profileId=pid,sourceId=x["id"],clubId=x["club"],position=x["position"],tier=x["tier"],rank=x["rank"],qualified=True))
 for x in old:
  if x["id"] in before and x["id"] not in now and all(y["sourceId"]!=x["id"] for y in removed):
   removed.append(dict(sourceId=x["id"],nameOriginal=x.get("nameOriginal") or x["name"],born=x.get("born"),club=x["club"],position=x["position"],competitionTier=x["tier"],competitionRank=x["rank"],qualified=False))
 w["meta"].setdefault("pendingCompetitionCandidateSync",{})[eid]=dict(source="data/"+eid+".json",baselineCommit=BASE,season=season,eligibleSourcePlayers=len(now),newlyEligibleSourcePlayers=len(now-before),removedEligibleSourcePlayers=len(before-now),existingCandidateIdentityMatches=len(linked),linked=linked,pending=pending,removed=removed,note="Only competition source qualification metadata changed; independent World ratings, selections and Hall of Fame preserved.")
 if True:
  olde=w["seasons"][season].setdefault("sourceEligibilityByCompetition",{}).setdefault("ligue1",{})
  olde.update(sourceFile="data/"+eid+".json",updated="2026-12-10",status="independent_final_source_eligibility",candidateCount=len(now),newlyQualifiedSourceIds=sorted(now-before),candidates=eligible)
 write(WORLD,w)
 return dict(topClass=len(now),candidateGained=len(now-before),candidateRemoved=len(before-now),worldLinked=len(linked),worldPending=len(pending))
def apply(season,spec):
 sha,blob,count,addn,remn,mcount,formation=spec; eid="ligue1-"+season
 p,sourcepath,src=source(season,spec)
 path=Path("data/"+eid+".json");mpath=Path("data/managers/"+eid+".json")
 d=read(path);m=read(mpath);a=read(ASS);old=copy.deepcopy(d["players"])
 for sourcefile in [path,mpath]:
  check(cmd("git","rev-parse",SOURCE_BASE+":"+str(sourcefile)).stdout==cmd("git","rev-parse",BASE+":"+str(sourcefile)).stdout,"target season advanced "+str(sourcefile))
 old_ass=json.loads(cmd("git","show",SOURCE_BASE+":"+str(ASS)).stdout)
 check(a["editions"][eid]==old_ass["editions"][eid],"manager edition advanced "+eid)
 check(not Path("audit/evaluation-applied/"+eid+".json").exists(),"prior application receipt now exists")
 oldmap={x["id"]:x for x in old}
 rows=parse_players(p,season,count);added=set(rows)-set(oldmap);removed=set(oldmap)-set(rows)
 if season=="2013-14":
  role_line=next(l for l in p.splitlines() if l.startswith("ROLE ADJUSTMENTS"))
  for r in json.loads(role_line[role_line.index("["):]):rows[r["id"]]["role"]=r["role"]

 check(len(added)==addn and len(removed)==remn,"addition/exclusion counts conflict")
 for pid in removed:
  check(pid in p,"removed ID absent from explicit source")
  check(not any(eid+":"+pid in x.get("sourceKeys",[]) for x in MASTER.values()),"removed ID has verified master binding: "+pid)
 newobjs=collections.defaultdict(list)
 for o in objects(p):
  if o.get("id") in added and o.get("born") and o.get("club") and (o.get("sources") or o.get("source")): newobjs[o["id"]].append(o)
 oldprofiles=profiles();pnames=profile_names(oldprofiles)
 for rid in removed:
  hits=[(pid,prof,r) for pid,prof in oldprofiles.items() for r in prof.get("records",[]) if r.get("sourceId")==rid and r.get("competition")=="ligue1" and r.get("season")==season]
  check(len(hits)==1,"excluded record identity ambiguous "+rid)
  pid,prof,rec=hits[0]
  if len(prof["records"])==1:
   master=read("data/player-master.json");check(pid not in master,"excluded last record has existing master "+pid)
   rec=copy.deepcopy(rec);rec.update(archiveStatus="excluded_from_active_candidate_pool",archiveReason="Independent final source excluded active candidate; preserve historical identity.")
   master[pid]=dict(nameKo=prof["nameKo"],nameOriginal=prof["nameOriginal"],born=prof["born"],previousIds=[],archivedRecords=[rec]);write("data/player-master.json",master)

 players=[]
 for pid,r in rows.items():
  if pid in oldmap:
   x=copy.deepcopy(oldmap[pid])
   check(not r["name"] or norm(r["name"]) in {norm(x.get(k)) for k in ("name","nameOriginal","nameKo","originalName")}|{norm(n) for n in x.get("verifiedAliases",[])},"source player name differs from actual ID: "+pid+" "+str(r["name"])+" vs "+str(x.get("name")))
   if r["club"]: check(r["club"]==x["club"],"club mismatch "+pid)
  else:
   objs=newobjs[pid];check(len(objs)>0,"no complete addition record "+pid)
   x=copy.deepcopy(max(objs,key=len))
   if not x.get("sources") and x.get("source"):x["sources"]=[x["source"]]
   if x.get("starts") is not None:x.setdefault("leagueStarts",x["starts"])
   if x.get("leagueStarts") is not None:x.setdefault("starts",x["leagueStarts"])
   check(not r["name"] or norm(r["name"]) in {norm(x.get(k)) for k in ("name","nameOriginal","nameKo","originalName")},"addition name mismatch "+pid)
   if r["club"]:check(r["club"]==x["club"],"addition club mismatch "+pid)
   for o in objs:
    for key in ("born","club","nameOriginal","position","tier","rank"):
     if key in o and key in x: check(o[key]==x[key],"conflicting added record "+pid+" "+key)
   for k in ("position","tier","rank"):
    if k in x:check(x[k]==r[k],"addition evaluation mismatch "+pid+" "+k)
   x.setdefault("assessmentRationale",x.get("reason") or x.get("candidateRationale") or "독립 최종 후보 근거: "+src)
   x.setdefault("currentSeasonStatsStatus","independent_final_source_record_partial_fields_preserved")
   n=norm(x.get("nameOriginal") or x["name"]);matches=pnames[n]
   same=[k for k in matches if oldprofiles[k].get("born")==x["born"]]
   check(len(same)<=1,"multiple canonical identity matches: "+pid)
   check(not matches or same,"existing same-name profile with conflicting date: "+pid)
   x.setdefault("name",x.get("nameOriginal") or x.get("originalName"));x.setdefault("nameOriginal",x.get("originalName") or x["name"]);x.setdefault("season",season);x["review"]="draft_unapproved";x.setdefault("clubId",x["club"]);x.setdefault("originalName",x["nameOriginal"]);x.setdefault("verificationStatus","partially_verified");x.setdefault("statsScope","Ligue 1 domestic league only")
   if "leagueStarts" in x:x.setdefault("starts",x["leagueStarts"])
   if "reason" in x:x.setdefault("assessmentRationale",x["reason"])
   if not x.get("clubNameOriginal"):
    club=next(c for c in d["clubs"] if c["id"]==x["club"])
    x["clubNameOriginal"]=club.get("nameOriginal") or club.get("name")
  if r.get("role"):x["role"]=r["role"]
  if x.get("role") in ("alternate","rotation","reserve"):
   x["sourceNominationRole"]=x["role"];x["role"]="backup"
   if pid in oldmap:rows[pid]["role"]="backup"
  if pid in added:
   x.setdefault("tierReview",x.get("assessmentRationale") or x.get("reason") or "독립 평가 원문 후보 근거: "+src)
   years=[f"{int(season[:4])-i}-{(int(season[:4])-i+1)%100:02d}" for i in (2,1,0)]
   x.setdefault("threeSeasonReview",{"status":"prior_season_evidence_pending","assessmentSeasons":years,"records":{y:({"status":"source_documented_current_season","source":x["sources"],"appearances":x.get("leagueAppearances"),"starts":x.get("leagueStarts"),"minutes":x.get("leagueMinutes")} if y==season else {"status":"not_independently_verified","appearances":None,"goals":None}) for y in years}})
   x.setdefault("evidence",{}).setdefault("currentSeason",x["sources"])
   official=[u for u in x["sources"] if "dfb.de/" in u or "schalke04.de/" in u]
   if official:x["evidence"].setdefault("officialRoster",official)
   y=season[:4]
   for dst,key in (("leagueGoals","goals"+y),("leagueAssists","assists"+y)):
    if key in x:x.setdefault(dst,x[key])
  if season=="1999-00" and pid=="ligue1-1999-00-sedan-laurent-huard":
   check("Huard 31경기 24선발" in p,"Huard source correction missing")
   check(x.get("leagueStarts") in (24,25),"Huard unexpected original start count")
   x["leagueStarts"]=x["starts"]=24
   rec=x.get("threeSeasonReview",{}).get("records",{}).get(season,{})
   if rec.get("starts")==25:rec["starts"]=24
   x["factCorrection"]={"field":"leagueStarts","from":25,"to":24,"source":src}
  if x.get("originalTacticalRole")==x.get("position") and x["position"]!=r["position"]:
   x["previousOriginalTacticalRole"]=x["originalTacticalRole"];x["originalTacticalRole"]=r["position"]
  x.update(position=r["position"],tier=r["tier"],displayTier=r["tier"],proposedTier=r["tier"],rank=r["rank"],review="approved",candidateStatus="approved",evaluationStatus="approved",rankStatus="independent_final_editorial_order",finalEvaluationSource="audit/"+eid+"-final-evaluation-20261210.txt")
  players.append(x)
 teams={q["club"] for q in d["qualifiers"]}
 check(all(x["club"] in teams for x in players),"ineligible player club")
 check(max(collections.Counter(x["club"] for x in players).values())<=22,"club cap >22")
 SLOTS["RDM"]="DM" if season=="2008-09" else "CM"
 SLOTS["RAM"]="RW"
 xi=parse_xi(p,rows)
 xicount=collections.Counter(SLOTS[slot] for slot,pid in xi)
 expected=collections.Counter({"GK":1,"CB":2,"LB":1,"RB":1})
 if formation=="4-3-1-2":expected.update({"DM":1,"CM":2,"CAM":1,"ST":2})
 elif formation=="4-3-3":expected.update({"DM":1,"CM":2,"LW":1,"RW":1,"ST":1})
 elif formation=="4-4-2":
  expected.update({"LW":1,"RW":1,"ST":2})
  expected.update({"CM":2} if season in ("2000-01","2004-05","2009-10") else {"DM":1,"CM":1})
 elif formation=="4-2-3-1":expected.update({"DM":1,"CM":1,"CAM":1,"LW":1,"RW":1,"ST":1})
 else:raise ValueError("Unknown formation")
 check(xicount==expected,"XI formation slot mismatch "+str(xicount))
 check(len(xi)==11 and len({pid for _,pid in xi})==11,"XI duplicates")
 managers=parse_managers(p,season,mcount)
 tenure=collections.Counter((side["team"],mid) for match in m["matches"] for side in (match["home"],match["away"]) if side["team"] in m["eligibleTeams"] for mid in set(side.get("managers",[])))
 for r in managers: check(r["id"] in MM and tenure[r["team"],r["id"]]>=11,"manager identity/tenure mismatch "+str(r)+" actual="+str(tenure[r["team"],r["id"]]))
 check({(r["team"],r["id"]) for r in managers}=={k for k,v in tenure.items() if v>=11},"manager candidate set differs from match records")
 edition=a["editions"][eid];oldmgr={(x["team"],x["id"]):x for x in edition["rankings"]}
 out=[]
 for r in managers:
  prev=copy.deepcopy(oldmgr.get((r["team"],r["id"]),{}));prev.update(r)
  prev.update(status="approved",finalDecision=True)
  prev["sources"]=list(dict.fromkeys([*oldmgr.get((r["team"],r["id"]),{}).get("sources",[]),*prev.get("sources",[]),src]))
  prev.setdefault("tactic","전술 평가 근거: 독립 최종 평가 원문 참조")
  out.append(prev)
 edition["rankings"]=out;edition["status"]="approved";edition["seasonWeights"]=[100,0,0]
 # Preserve all existing independent World evaluations; add only ungraded newly eligible identities.
 w=a["world"][season]
 comps=["premierleague","laliga","seriea","bundesliga","ligue1","ucl","uel","uecl"]
 eligible_manager={r["id"] for c in comps for r in a["editions"].get(c+"-"+season,{}).get("rankings",[]) if r["tier"] in TOP}
 covered={r["id"] for k in ["rankings","notSelected","held"] for r in w.get(k,[])}
 # Retain prior independently evaluated rows when source eligibility changes, with explicit exception metadata.
 # The coverage verifier checks current candidates plus explicitly retained historical evaluations.
 lost=covered-eligible_manager
 if lost:
  for r in w.get("held",[])[:]:
   if r["id"] in lost and r.get("status")=="pending_independent_world_review":
    w["held"].remove(r);covered.remove(r["id"])
  lost=covered-eligible_manager
  if lost:
   w["retainedIndependentSourceEligibility"]={mid:{"reason":"Independent World decision retained despite changed domestic qualification; no reevaluation authorized.","source":src} for mid in sorted(lost)}
 for mid in sorted(eligible_manager-covered):
  r=next(r for c in comps for r in a["editions"].get(c+"-"+season,{}).get("rankings",[]) if r["id"]==mid and r["tier"] in TOP)
  w.setdefault("held",[]).append(dict(id=mid,team=r["team"],status="pending_independent_world_review",competitions=[c for c in comps if any(q["id"]==mid and q["tier"] in TOP for q in a["editions"].get(c+"-"+season,{}).get("rankings",[]))],reason="국내 대회 확정 평가에 따른 신규 통합 후보 자격. 별도 통합 평가 전까지 티어·순위 미부여.",sources=list(dict.fromkeys([*r["sources"],src]))))
 edition["context"]="독립 최종 평가 원문의 확정 상대평가. 해당 국내 리그 시즌 100%; 원본 경기 기록 및 World 독립 평가 보존."
 if True:m["evaluations"]=out
 d["players"]=players;d["meta"]["candidateCount"]=count;d["meta"]["formation"]=formation
 d["meta"].setdefault("tierProposal",{}).update(status="independent_final_evaluation",candidateCount=count,tierAssigned=count,rankAssigned=count)
 d["meta"].setdefault("positionalRanking",{}).update(status="independent_final_evaluation",scope="1..N in each final primary position")
 if isinstance(d.get("positionStatus"),dict):
  d["positionStatus"]={k:"independent_final_evaluation" for k in d["positionStatus"]}
 d["meta"]["tierStatus"]="independent_final_evaluation";d["meta"]["positionRankStatus"]="independent_final_evaluation";d["meta"]["playerCandidateStatus"]="independent_final_evaluation";d["meta"]["positionValidationStatus"]="independent_final_evaluation"
 d["meta"]["label"]=f"{season} Ligue 1 · {count}명 독립 최종 평가 반영"
 d["meta"]["status"]="approved"
 d["meta"]["playerApprovalUnchanged"]=False
 if isinstance(d["meta"].get("playerIntegration"),dict):d["meta"]["playerIntegration"].update(state="approved",reviewedCandidateCount=count)
 d["meta"]["provisionalTierCounts"]={t:sum(x["tier"]==t for x in players) for t in TIERS}
 for k,v in {"leagueTopClassCount":sum(x["tier"] in TOP for x in players),"worldClassCount":sum(x["tier"] in TIERS[:2] for x in players),"birthdatesPopulatedCount":sum(bool(x.get("born")) for x in players)}.items():
  if k in d["meta"]:d["meta"][k]=v
 for key in ("tierSummary","tierDistribution"):
  if key in d["meta"]:
   dist=collections.Counter(x["tier"] for x in players);d["meta"][key]={k:dist.get({"A0":"A","B0":"B","C0":"C"}.get(k,k),0) for k in d["meta"][key]}
 history=d["meta"].get("verificationSummary",{}).get("priorSeasonRecordCounts")
 if isinstance(history,dict):
  for y in history:history[y]=sum(x.get("threeSeasonReview",{}).get("records",{}).get(y,{}).get("appearances") is not None for x in players)
 if "uniquePhysicalPlayersCount" in d["meta"]:d["meta"]["uniquePhysicalPlayersCount"]=len({(x.get("nameOriginal"),x.get("born")) for x in players})
 if "updatedCandidateCount" in d.get("candidateAudit",{}):d["candidateAudit"]["updatedCandidateCount"]=count
 
 d["meta"]["independentFinalEvaluation"]={"status":"complete_independent_review","sourceBlobSha":blob,"evaluated":count,"added":addn,"excluded":remn,"source":src}
 if not isinstance(d["meta"].get("bestXiReview",{}),dict):d["meta"]["bestXiReview"]={"previousReview":d["meta"]["bestXiReview"]}
 d["meta"].setdefault("bestXiReview",{}).update(formation=formation,source="audit/"+eid+"-final-evaluation-20261210.txt",status="approved",size=11,note="Independent final editorial decision.")
 d["bestXi"]=[dict(playerId=pid,position=SLOTS[slot],displayPosition=SLOTS[slot],tacticalSlot=slot,actualPosition=rows[pid]["position"],seasonPrimaryPosition=rows[pid]["position"],status="approved",alternates=[],reason="독립 최종 평가 원문의 확정 Best XI: "+src) for slot,pid in xi]
 if isinstance(d.get("candidateAudit"),dict):
  if "currentYearNominees" in d["candidateAudit"]:d["candidateAudit"]["currentYearNominees"]=count
  d["candidateAudit"]["independentFinalEvaluation"]={"status":"COMPLETE","evaluated":count,"added":addn,"excluded":remn,"sourceBlobSha":blob}
 if isinstance(d["meta"].get("historicalValidation"),dict) and "birthDatesMissing" in d["meta"]["historicalValidation"]:d["meta"]["historicalValidation"]["birthDatesMissing"]=sum(not x.get("born") for x in players)
 if "tierDistribution" in d["meta"]:
  dist=collections.Counter(x["tier"] for x in players);d["meta"]["tierDistribution"]={k:dist.get({"A0":"A","B0":"B","C0":"C"}.get(k,k),0) for k in d["meta"]["tierDistribution"]}
 # Persist exact source-derived expectations and original facts, independent of the generated output.
 normalized_p="\n".join(line.rstrip() for line in p.split("\n"))
 manifest={"rawAuditSha256":__import__("hashlib").sha256(p.encode()).hexdigest(),"whitespaceNormalization":"trailing whitespace only; exact raw source retained at pinned source commit","schema":"football-archive-final-source-verification-v1","season":season,"sourceBlobSha":blob,"sourceCommitSha":sha,"sourceAudit":"audit/"+eid+"-final-evaluation-20261210.txt","auditSha256":__import__("hashlib").sha256(normalized_p.encode()).hexdigest(),"formation":formation,"players":{pid:[r["position"],r["tier"],r["rank"]] for pid,r in rows.items()},"xi":[list(x) for x in xi],"xiDisplay":{pid:SLOTS[slot] for slot,pid in xi},"managers":[[r["id"],r["team"],r["tier"],r["rank"],r["bestManager"]] for r in managers],"added":sorted(added),"removed":sorted(removed),"oldFacts":{x["id"]:{k:(rows[x["id"]].get("role") or x.get(k)) if k=="role" else (24 if season=="1999-00" and x["id"]=="ligue1-1999-00-sedan-laurent-huard" and k=="leagueStarts" else x.get(k)) for k in ("club","born","nameOriginal","nameKo","role","leagueAppearances","leagueStarts","leagueGoals","leagueAssists","leagueMinutes")} for x in old if x["id"] not in removed},"newFacts":{x["id"]:{k:x.get(k) for k in ("club","born","nameOriginal","nameKo","role","leagueAppearances","leagueStarts","leagueGoals","leagueAssists","leagueMinutes")} for x in players if x["id"] in added},"qualifiers":d["qualifiers"],"standings":d["standings"]}
 write("audit/evaluation-verified-source/"+eid+".json",manifest)
 write(path,d)
 if True:write(mpath,m)
 write(ASS,a)

 audit=Path("audit/"+eid+"-final-evaluation-20261210.txt");audit.write_text(normalized_p)
 cmd("node","scripts/build-player-directory.mjs")
 extra=sync_world(season,old,players,profiles(),src)
 cmd("node","scripts/build-manager-directory.mjs")
 cmd("node","scripts/audit-world-candidate-evidence.mjs")
 # Verify the exact finalized source values after rebuilding.
 saved=read(path)
 check({x["id"]:(x["position"],x["tier"],x["rank"]) for x in saved["players"]}=={pid:(r["position"],r["tier"],r["rank"]) for pid,r in rows.items()},"post-write exact comparison failed")
 check([(x["tacticalSlot"],x["playerId"]) for x in saved["bestXi"]]==xi,"post-write XI comparison failed")
 if True:check(read(mpath)["evaluations"]==read(ASS)["editions"][eid]["rankings"],"manager arrays differ")
 check([(x["id"],x["team"],x["tier"],x["rank"],x["bestManager"]) for x in read(ASS)["editions"][eid]["rankings"]]==[(x["id"],x["team"],x["tier"],x["rank"],x["bestManager"]) for x in managers],"exact manager comparison failed")
 check(read(mpath)["matches"]==m["matches"],"raw matches changed")
 check(all(x.get("proposedTier")==x["tier"] for x in saved["players"]),"proposedTier mismatch")
 return dict(players=count,added=addn,excluded=remn,managers=mcount,bestXi=11,bestManager=managers[0]["id"],sourceValues="exact",worldIndependentRatings="unchanged",**extra)

def changed(): return set(cmd("git","diff","--name-only",BASE).stdout.splitlines())|set(cmd("git","ls-files","--others","--exclude-standard").stdout.splitlines())
def snapshot():
 # The working tree contains only the approved batch so far and two temporary runner files.
 return {x:Path(x).read_bytes() if Path(x).exists() else None for x in changed()}
def restore(snap):
 for x in changed()|set(snap):
  if x in snap:
   if snap[x] is None:Path(x).unlink(missing_ok=True)
   else:Path(x).parent.mkdir(parents=True,exist_ok=True);Path(x).write_bytes(snap[x])
  else:
   q=subprocess.run(["git","show",BASE+":"+x],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
   if q.returncode==0:Path(x).parent.mkdir(parents=True,exist_ok=True);Path(x).write_bytes(q.stdout)
   else:Path(x).unlink(missing_ok=True)
def core():
 p=cmd("node","--test","scripts/test-archive-2.mjs","scripts/test-manager-archive.mjs","scripts/test-hall-of-fame.mjs",check=False)
 print(p.stdout,flush=True);check(p.returncode==0,"existing core tests failed")
 for script in ["verify-world-integration.mjs","audit-global-player-structure.mjs","verify-held-same-date-groups.mjs"]:
  p=cmd("node","scripts/"+script,check=False);print(script,p.stdout[-2500:],flush=True);check(p.returncode==0,"existing test failed "+script)
def verify_manifest(season):
 eid="ligue1-"+season
 f=read("audit/evaluation-verified-source/"+eid+".json")
 d=read("data/"+eid+".json")
 check(len(d["players"])==len(f["players"]) and {x["id"]:[x["position"],x["tier"],x["rank"]] for x in d["players"]}==f["players"],"final exact candidate values")
 check(d["meta"]["formation"]==f["formation"] and [[x["tacticalSlot"],x["playerId"]] for x in d["bestXi"]]==f["xi"],"final exact XI")
 check(all(x["displayTier"]==x["tier"] and x["review"]=="approved" for x in d["players"]),"final player state")
 m=read("data/managers/"+eid+".json");a=read(ASS)["editions"][eid]
 check(m["evaluations"]==a["rankings"] and [[x["id"],x["team"],x["tier"],x["rank"],x["bestManager"]] for x in a["rankings"]]==f["managers"],"final exact manager list")
 check(d["qualifiers"]==f["qualifiers"] and d["standings"]==f["standings"],"standings/qualifiers preserved")
 facts={**f["oldFacts"],**f["newFacts"]}
 check(all(all(x.get(k)==v for k,v in facts[x["id"]].items()) for x in d["players"]),"factual data mismatch")
 check(__import__("hashlib").sha256(Path(f["sourceAudit"]).read_bytes()).hexdigest()==f["auditSha256"],"source audit digest")
def protect_world():
 w=read(WORLD);b=json.loads(cmd("git","show",BASE+":data/world-index.json").stdout)
 check(w["players"]==b["players"],"World identity list changed")
 for season in b["seasons"]:
  for key in ["worldClass","bestXi","candidates"]:
   check(w["seasons"][season][key]==b["seasons"][season][key],"World selection changed")
 before=json.loads(cmd("git","show",BASE+":"+str(ASS)).stdout)
 current=read(ASS)
 for sy,bw in before["world"].items():
  for k in ("rankings","notSelected"):
   check(current["world"][sy].get(k)==bw.get(k),"World manager ratings changed")
 for eid in before["editions"]:
  if eid not in {"ligue1-"+s for s in SPECS}:check(current["editions"][eid]==before["editions"][eid],"other manager edition changed "+eid)
 check(RAT.read_bytes()==subprocess.check_output(["git","show",BASE+":"+str(RAT)]),"independent World rating blob changed")
def main():
 cmd("git","fetch","--no-tags","origin","+refs/heads/archive-eval/*:refs/remotes/origin/archive-eval/*")
 check(cmd("git","ls-remote","origin","refs/heads/main").stdout.split()[0]==BASE,"main advanced before execution")
 for branch,sha in PINNED_BRANCHES:
  key=branch.split("/",1)[1]
  candidates=[key] if not key.startswith("worldcup-") else [key,key.split("-")[0]+"-"+key.split("-")[1]]
  for eid in dict.fromkeys(candidates):
   path="audit/evaluation-inbox/"+eid+".json"
   v=cmd("git","show",sha+":"+path,check=False)
   if v.returncode:continue
   try:
    j=json.loads(v.stdout)
    blob=cmd("git","rev-parse",sha+":"+path).stdout.strip()
    receipt=Path("audit/evaluation-applied/"+eid+".json")
    old=read(receipt) if receipt.exists() else {}
    print(json.dumps({"snapshot":eid,"sourceBlob":blob,"sourceCommit":sha,"status":j.get("status"),"receiptMatch":old.get("sourceBlobSha")==blob,"schema":j.get("schema"),"innerComplete":str(j.get("patch","")).startswith("STATUS: COMPLETE")},ensure_ascii=False),flush=True)
   except Exception as e:print("Snapshot parse failure",eid,str(e),flush=True)
   break
  else:print("Snapshot source path missing",branch,sha,flush=True)
 core()
 check(cmd("node","scripts/verify-ligue1.mjs").returncode==0,"baseline Ligue 1 validation")
 good=[]
 for season,spec in SPECS.items():
  existing=Path("audit/evaluation-applied/ligue1-"+season+".json")
  if existing.exists():
   rec=read(existing)
   check(rec["sourceCommitSha"]==spec[0] and rec["sourceBlobSha"]==spec[1] and rec["status"]=="APPLIED","previous staged receipt mismatch")
   verify_manifest(season)
   cmd("node","scripts/verify-ligue1-"+season+".mjs")
   REPORT[season]={"status":"PREVIOUSLY_VERIFIED",**rec["verificationSummary"]}
   continue
  snap=snapshot()
  try:
   legacy="scripts/verify-ligue1-"+season+".mjs"
   p=cmd("node",legacy,check=False)
   print("legacy baseline",season,p.returncode,p.stdout[-2000:],flush=True)
   result=apply(season,spec)
   verify_manifest(season)
   protect_world()
   core()
   check(cmd("node","scripts/verify-ligue1.mjs").returncode==0,"Ligue 1 structural verifier")
   result["existingTests"]="existing core archive, manager, Hall of Fame, World integration, global player structure, held same-date groups, Ligue 1 structural verifier, exact pinned final source comparisons passed"
   result["derivedIndexes"]="rebuilt";result["deployment"]="not asserted"
   eid="ligue1-"+season;sha,blob,*_=spec
   receipt="audit/evaluation-applied/"+eid+".json"
   write(receipt,dict(schema="football-archive-applied-v1",competition="ligue1",season=season,sourceBranch="archive-eval/"+eid,sourcePath="audit/evaluation-inbox/"+eid+".json",sourceBlobSha=blob,sourceCommitSha=sha,baseCommitSha=SOURCE_BASE,applicationBaseCommitSha=BASE,status="APPLIED",changedPaths=sorted(changed()|{receipt}),verificationSummary=result))
   # Keep the draft checks intact for draft states, as on the already merged previous Ligue 1 batch.
   lp=Path(legacy);legacy_text=lp.read_text()
   if "verifyFinalLigue1Season" not in legacy_text:
    header="import {verifyFinalLigue1Season} from './verify-ligue1-final.mjs';\nif(verifyFinalLigue1Season('"+season+"'))process.exit(0);\n"
    if legacy_text.startswith("#!"):
     n=legacy_text.index("\n")+1;legacy_text=legacy_text[:n]+header+legacy_text[n:]
    else:legacy_text=header+legacy_text
    lp.write_text(legacy_text)
   check(cmd("node",legacy).returncode==0,"approved exact season verifier")
   browser=Path("scripts/verify-ligue1-"+season+"-browser.mjs")
   if browser.exists():
    old_browser=browser.read_text()
    # Direct shared wrapper: update its old draft count to the exact pinned final count.
    new_browser,n=re.subn(r'(verifyLigue1Season\(["\x27]'+season+r'["\x27],\s*)\d+',lambda match:match[1]+str(spec[2]),old_browser)
    if n==0:
     check("playwright" in old_browser or "verify" in old_browser,"unexpected legacy browser format")
     legacy_browser=browser.with_name(browser.stem+"-legacy-draft.mjs")
     check(not legacy_browser.exists(),"legacy browser already exists")
     legacy_browser.write_text(old_browser)
     new_browser="import {readFileSync} from 'node:fs';\nimport {verifyLigue1Season} from './verify-ligue1-live.mjs';\nconst data=JSON.parse(readFileSync(new URL('../data/ligue1-"+season+".json',import.meta.url)));\nif(data.meta.status==='approved')await verifyLigue1Season('"+season+"',"+str(spec[2])+",data.qualifiers.length,data.standings.length);\nelse await import('./"+legacy_browser.name+"');\n"
    else:check(n==1,"ambiguous browser wrapper")
    browser.write_text(new_browser)
    cmd("node","--check",str(browser))
   result["existingTests"]+="; approved exact season verifier passed; browser wrapper syntax passed; legacy draft baseline exit "+str(p.returncode)
   b=cmd("node","scripts/verify-ligue1-"+season+"-browser.mjs",check=False)
   print("Local Chromium",season,b.stdout[-5000:],flush=True)
   check(b.returncode==0,"local approved-season Chromium test failed: "+b.stdout[-1500:])
   result["existingTests"]+="; local Chromium approved season checks passed"
   good.append((season,result));REPORT[season]={"status":"VERIFIED",**result}
  except Exception as e:
   REPORT[season]={"status":"HELD","reason":str(e),"trace":__import__("traceback").format_exc()}
   restore(snap)
  print(json.dumps({"season":season,**REPORT[season]},ensure_ascii=False),flush=True)
 if not good and not any(x.get("status")=="PREVIOUSLY_VERIFIED" for x in REPORT.values()):raise SystemExit("No season passed; "+json.dumps(REPORT,ensure_ascii=False))
 core()
 protect_world()
 for season,spec in SPECS.items():
  if not Path("audit/evaluation-applied/ligue1-"+season+".json").exists():continue
  verify_manifest(season)
  cmd("node","scripts/verify-ligue1-"+season+".mjs")
  b=cmd("node","scripts/verify-ligue1-"+season+"-browser.mjs",check=False)
  print("Final local Chromium",season,b.stdout[-3500:],flush=True)
  check(b.returncode==0,"final local Chromium test failed "+season+" "+b.stdout[-1500:])
 check(cmd("git","ls-remote","origin","refs/heads/main").stdout.split()[0]==BASE,"main advanced; no push")
 for p in [Path(".github/workflows/temp-evaluation-ligue1-1406-retry.yml"),Path("scripts/temp-evaluation-ligue1-1406-retry.py")]:p.unlink()
 common=changed()-{".github/workflows/temp-evaluation-ligue1-1406-retry.yml","scripts/temp-evaluation-ligue1-1406-retry.py"}
 for season,result in good:
  eid="ligue1-"+season;sha,blob,*_=SPECS[season];receipt="audit/evaluation-applied/"+eid+".json"
  write(receipt,dict(schema="football-archive-applied-v1",competition="ligue1",season=season,sourceBranch="archive-eval/"+eid,sourcePath="audit/evaluation-inbox/"+eid+".json",sourceBlobSha=blob,sourceCommitSha=sha,baseCommitSha=SOURCE_BASES.get(season,"f47b49b77d0e8bfaced8838111db5287b1b4d08a"),applicationBaseCommitSha=BASE,status="APPLIED",changedPaths=sorted(common|{receipt}),verificationSummary=result))
 cmd("git","add","-A")
 cmd("git","diff","--cached","--check")
 cmd("git","config","user.name","football-archive evaluation")
 cmd("git","config","user.email","41898282+github-actions[bot]@users.noreply.github.com")
 cmd("git","commit","-m","Apply verified pinned Ligue 1 evaluation results")
 cmd("git","push","origin","HEAD:refs/heads/"+BRANCH)
 print(json.dumps({"commit":cmd("git","rev-parse","HEAD").stdout.strip(),"results":REPORT},ensure_ascii=False),flush=True)
main()
