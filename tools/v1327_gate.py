"""Read-only full-film preflight. A reviewer must explicitly accept every shot."""
from pathlib import Path
import json,sys
root=Path(sys.argv[1]) if len(sys.argv)>1 else Path('out/v1327-review')
p=root/'acceptance.json'
if not p.exists():raise SystemExit('BLOCKED: no human visual acceptance record')
a=json.loads(p.read_text());required=['11','4','91','13','16','dashuifa']
if root.name in ('v1328-review','v1329-review'):required.append('sequence')
if root.name=='v1329-review':required.append('92')
missing=[s for s in required if a.get('shots',{}).get(s,{}).get('status')!='accepted' or not a['shots'][s].get('reviewer')]
if missing:raise SystemExit('BLOCKED: visual acceptance pending: '+', '.join(missing))
if not a.get('full_film_render_authorized'):raise SystemExit('BLOCKED: full-film render not authorized')
print('Selected cut approved for production; technical preflight still required.')
