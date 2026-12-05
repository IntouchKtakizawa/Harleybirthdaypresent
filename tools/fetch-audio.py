"""Download generated audio. Usage: python3 tools/fetch-audio.py <status.json> <section>
status.json is an ElevenLabs creative_get_flow_run_status result."""
import json, sys, os, urllib.request
jobs = json.load(open('tools/audio-jobs.json'))
st = json.load(open(sys.argv[1]))
section = sys.argv[2]
outdir = 'public/audio/voice' if section == 'eleven' else 'public/audio/music'
by = {g['id']: g for g in st['generations']}
for name, (gid, sid) in jobs[section].items():
    g = by.get(gid)
    if not g or g['status'] != 'completed':
        continue
    out = f"{outdir}/{name}.mp3"
    if os.path.exists(out):
        continue
    urllib.request.urlretrieve(g['content_url'], out)
    print(name, g.get('duration_secs'), os.path.getsize(out))
