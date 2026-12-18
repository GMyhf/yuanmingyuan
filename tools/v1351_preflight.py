"""Read-only check of the released cut's local fallback sources and audio."""
import hashlib,json,subprocess as sp
from pathlib import Path
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
r=Path('out/v1330-film')
out=Path('out/v1351-review')
movie=r/'yuanmingyuan-v1330-4k.mp4'
def sha(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
expected=json.loads((r/'frame-sha256.json').read_text())|json.loads((r/'reuse-sha256.json').read_text())
def verify(item):
    p,h=item
    return p if not Path(p).is_file() or sha(Path(p))!=h else None
with ThreadPoolExecutor(3) as pool:
    errors=list(filter(None,pool.map(verify,expected.items())))
counts=Counter(Path(p).parent.name for p in expected)
assert len(expected)==2256 and len(counts)==11
audio=json.loads((r/'audio-reference.json').read_text())
for a in audio:
    data=sp.check_output(['ffmpeg','-nostdin','-v','error','-i',movie,'-map',f"0:a:{a['track']}",'-c','copy','-f','adts','-'])
    assert hashlib.sha256(data).hexdigest()==a['sha256']
digest=sha(movie)
assert digest==json.loads((r/'assembly-validation.json').read_text())['movie_sha256']
result=dict(baseline=str(movie),sha256=digest,verified_audio=audio,source_counts=counts,missing_or_changed=errors,
            overlap=36,output_frames=2220,production_started=False)
(out/'baseline-check.json').write_text(json.dumps(result,indent=2))
print(counts,len(errors),errors[:3])
assert not errors
