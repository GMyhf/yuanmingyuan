"""Shared file contracts. Can be imported without Blender or NumPy."""

import hashlib
import json
import struct
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
OUT = REPO / 'out' / 'film16_17'
REFERENCE = {int(k): v for k, v in json.loads((HERE / 'reference.json').read_bytes()).items()}
IMAGES = {
    n: {name for name in files if name.endswith(('.png', '.jpg', '.hdr'))} for n, files in REFERENCE.items()
}
SHOTS = {16: 'ink', 17: 'fanghu'}
LENGTH = {16: 120, 17: 168}
TAKE = {16: 'C', 17: 'B'}
MID = {16: 71, 17: 84}


def inputs(n):
    return OUT / str(n) / 'inputs'


def digest(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def hashes(n, folder):
    return {key: digest(folder / key) for key in REFERENCE[n]}


def verify_sources(n, folder, exact=False):
    manifest = json.loads((folder / 'manifest.json').read_bytes())
    files = hashes(n, folder)
    require(manifest['shot'] == n and files == manifest['files'], 'Inputs changed after preparation')
    differences = [key for key in files if files[key] != REFERENCE[n][key]]
    if differences:
        print('Different from reference:', ', '.join(differences), flush=True)
    require(not exact or not differences, 'Reference hashes differ')
    for name in IMAGES[n]:
        if name.endswith(('.hdr', '.jpg')):
            require(files[name] == REFERENCE[n][name], 'Changed Poly Haven material: ' + name)
    return {key: files[key] for key in sorted(IMAGES[n])}


def verify_images(scene, n):
    import bpy

    expected = json.loads(scene['image_sha256'])
    require(set(expected) == IMAGES[n], 'Image list')
    packed = {}
    for image in bpy.data.images:
        if image.source != 'FILE':
            continue
        name = image.filepath.replace('\\', '/').rsplit('/', 1)[-1]
        require(name not in packed and len(image.packed_files) == 1 and image.packed_file, name)
        require(
            image.filepath.replace('\\', '/')
            == image.packed_files[0].filepath.replace('\\', '/')
            == '//inputs/' + name,
            'Unpacked or absolute path: ' + name,
        )
        packed[name] = hashlib.sha256(image.packed_file.data).hexdigest()
    require(packed == expected, 'Packed image data')


def frames(spec, n):
    if spec == 'all':
        return list(range(LENGTH[n]))
    result = []
    for part in spec.split(','):
        pair = part.split('-')
        require(len(pair) in (1, 2), 'Frame interval')
        first, last = int(pair[0]), int(pair[-1])
        require(0 <= first <= last < LENGTH[n], 'Out-of-range frame in ' + part)
        result.extend(range(first, last + 1))
    require(result and len(set(result)) == len(result), 'Duplicate frame')
    return result


def png_size(path):
    with Path(path).open('rb') as f:
        header = f.read(24)
        require(header[:8] == b'\x89PNG\r\n\x1a\n' and header[12:16] == b'IHDR', 'PNG header')
        f.seek(-12, 2)
        require(f.read() == b'\0\0\0\0IEND\xaeB\x60\x82', 'Incomplete PNG')
        return struct.unpack('>II', header[16:])


def exr_size(path):
    def read_name():
        key = bytearray()
        while len(key) < 256:
            v = f.read(1)
            if v == b'\0':
                return key.decode('ascii')
            require(v, 'Invalid EXR')
            key.extend(v)
        raise ValueError('EXR attribute name')

    with Path(path).open('rb') as f:
        require(f.read(4) == b'v/1\x01', 'EXR magic')
        f.read(4)
        dimensions = None
        rgb = False
        while True:
            name = read_name()
            if not name:
                break
            kind = read_name()
            length = struct.unpack('<I', f.read(4))[0]
            require(length < 16777216, 'EXR attribute size')
            data = f.read(length)
            require(len(data) == length, 'Truncated EXR header')
            if name == 'dataWindow' and kind == 'box2i':
                x, y, right, top = struct.unpack('<iiii', data)
                dimensions = right - x + 1, top - y + 1
            elif name == 'channels' and kind == 'chlist':
                rgb = all(ch + b'\0\x01\0\0\0' in data for ch in (b'R', b'G', b'B'))
        require(rgb and dimensions, 'Expected RGB half EXR')
        return dimensions
