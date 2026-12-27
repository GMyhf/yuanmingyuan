"""Build local inputs from repository geometry, a locally supplied font and four CC0 files."""

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from urllib.request import urlopen

sys.dont_write_bytecode = True
from common import HERE, IMAGES, REPO, SHOTS, digest, hashes, inputs, require, verify_sources  # noqa: E402

EXPORT = HERE / 'export'


def run(*args, cwd):
    subprocess.run([str(x) for x in args], cwd=cwd, check=True)


def materials(dest, local):
    catalog = json.loads((REPO / 'tools/film9/inputs.json').read_bytes())
    for name in sorted(IMAGES[17]):
        if not name.endswith(('.hdr', '.jpg')):
            continue
        item = catalog['materials/' + name]
        target = dest / name
        if local:
            shutil.copyfile(local / name, target)
        else:
            url = item['url']
            require(url.startswith('https://dl.polyhaven.org/file/ph-assets/'), 'Unexpected origin')
            with urlopen(url, timeout=120) as response:
                data = response.read(item['bytes'] + 1)
            target.write_bytes(data)
        require(target.stat().st_size == item['bytes'] and digest(target) == item['sha256'], name)
        print('Verified', name, flush=True)


def fanghu(args, tmp, dest):
    from PIL import ImageFont

    face = ImageFont.truetype(str(args.font), 96)
    missing = bytes(face.getmask('\uffff'))
    for glyph in '哕鸾殿':
        require(bytes(face.getmask(glyph)) != missing, 'Missing ' + glyph)
    dest.mkdir()
    materials(dest, args.materials)
    # Keep the temporary JS modules under out/ so they resolve the locked node_modules.
    # Only the private copy of masonry.js gets the corner correction.
    stage = tmp / 'scene'
    stage.mkdir()
    shutil.copytree(REPO / 'src', stage / 'src', ignore=shutil.ignore_patterns('*.map'))
    for name in ('export.mjs', 'props.mjs', 'stones.mjs'):
        shutil.copyfile(EXPORT / name, stage / name)
    run(sys.executable, '-B', EXPORT / 'terrace.py', stage, cwd=stage)
    for name in ('export.mjs', 'props.mjs', 'stones.mjs'):
        run(args.node, name, cwd=stage)
    run(args.node, REPO / 'tools/v141_beasts.mjs', stage / 'raw/beast/set', cwd=stage)
    for name in ('garden.bin', 'garden.json'):
        shutil.copyfile(stage / 'raw' / name, dest / name)
    for name in ('architecture.py', 'stones.py'):
        run(sys.executable, '-B', EXPORT / name, stage, dest, cwd=stage)
    run(args.node, EXPORT / 'atlas.mjs', args.browser, dest, cwd=stage)
    run(
        args.blender,
        '-b',
        '--factory-startup',
        '--disable-autoexec',
        '-t',
        2,
        '--python-exit-code',
        1,
        '--python',
        EXPORT / 'sign.py',
        '--',
        dest,
        args.font,
        cwd=stage,
    )


def executable(name):
    location = shutil.which(name)
    if not location:
        raise FileNotFoundError(name)
    return Path(location).resolve()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('shot', type=int, choices=SHOTS)
    parser.add_argument('--font', type=Path, help='Local Chinese TTF. The font is never copied.')
    parser.add_argument('--font-index', type=int, default=0, help='TTC face for 16 only')
    parser.add_argument('--check', action='store_true', help='Check existing files, no generation')
    parser.add_argument('--exact', action='store_true', help='Also require the reference SHA-256 values')
    parser.add_argument('--browser', help='Path to a local Chrome or Edge, for 17')
    parser.add_argument('--node', default='node')
    parser.add_argument('--blender', default='blender')
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--materials', type=Path, help='Reuse the four files from film9')
    group.add_argument('--download', action='store_true', help='Download just those four files')
    args = parser.parse_args()
    target = inputs(args.shot)
    if args.check:
        verify_sources(args.shot, target, args.exact)
        print('Inputs OK', args.shot)
        return
    if target.exists():
        raise FileExistsError(f'{target} already exists. Use --check to verify it.')
    if not args.font or not args.font.is_file():
        parser.error('Supply --font with an existing path')
    args.font = args.font.resolve()
    if args.shot == 17:
        if args.font_index or not args.browser or not (args.materials or args.download):
            parser.error('Shot 17 requires a single-face font, --browser and --materials DIR or --download')
        args.node = executable(args.node)
        args.blender = executable(args.blender)
        args.browser = executable(args.browser)
    elif args.materials or args.download or args.browser:
        parser.error('Shot 16 needs only --font and optionally --font-index')
    for key in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS'):
        os.environ[key] = '1'
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='prepare-', dir=target.parent) as temp:
        tmp = Path(temp)
        dest = tmp / 'inputs'
        if args.shot == 16:
            from ink.paper import generate

            dest.mkdir()
            generate(dest, args.font, args.font_index)
        else:
            fanghu(args, tmp, dest)
        record = dict(
            shot=args.shot,
            font_sha256=digest(args.font),
            font_index=args.font_index,
            files=hashes(args.shot, dest),
        )
        (dest / 'manifest.json').write_text(json.dumps(record, indent=2) + '\n', encoding='utf8')
        verify_sources(args.shot, dest, args.exact)
        if target.exists():
            raise FileExistsError(target)
        dest.rename(target)
    print('Ready', target)


if __name__ == '__main__':
    main()
