#!/usr/bin/env python3
"""Exercise the installed app through Android accessibility, then verify ERP stock."""
import json
import re
import subprocess
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET


def adb(*args):
    return subprocess.check_output(['adb', *args], text=True, stderr=subprocess.STDOUT)


def hierarchy():
    path = '/data/local/tmp/fuelme.xml'
    # Flutter's semantics tree may still be attaching during the first frame.
    result = adb('shell', 'uiautomator', 'dump', path)
    if 'dumped to' not in result.lower():
        raise ValueError(result.strip())
    xml = adb('shell', 'cat', path)
    return ET.fromstring(xml[xml.index('<?xml'):])


def find(label, timeout=50):
    deadline = time.monotonic() + timeout
    detail = ''
    while time.monotonic() < deadline:
        try:
            root = hierarchy()
        except (ValueError, ET.ParseError, subprocess.CalledProcessError) as error:
            detail = str(error)
            time.sleep(1)
            continue
        nodes = list(root.iter('node'))
        # Android can omit Flutter InputDecoration hints in UIAutomator XML.
        # The login and lookup screens each have one field. With the product
        # selected, expiry and pieces are the last two fields in reading order.
        position = {'Geslo': 0, 'EAN koda': 0, 'Rok uporabe': -2, 'Prešteta količina': -1}
        if label in position:
            fields = [n for n in nodes if n.get('class') == 'android.widget.EditText']
            if fields and (position[label] == 0 or len(fields) >= 2):
                print('Input', label, flush=True)
                return fields[position[label]]
        for node in nodes:
            if any(label in node.get(attr, '') for attr in ('text', 'content-desc')):
                print('Found', label, flush=True)
                return node
        # Never log typed input or passwords.
        detail = [n.get('content-desc') for n in nodes
                  if n.get('content-desc') and n.get('class') != 'android.widget.EditText']
        time.sleep(0.5)
    raise AssertionError(f'Could not find {label!r}, last screen: {detail}')


def tap(label):
    node = find(label)
    coords = list(map(int, re.findall(r'\d+', node.attrib['bounds'])))
    adb('shell', 'input', 'tap', str((coords[0] + coords[2]) // 2), str((coords[1] + coords[3]) // 2))


def enter(label, value):
    tap(label)
    time.sleep(0.5)
    adb('shell', 'input', 'text', value)
    time.sleep(0.4)
    # BACK only dismisses an actually visible IME; otherwise it could leave the app.
    ime = adb('shell', 'dumpsys', 'input_method')
    if re.search(r'mInputShown=true|isInputViewShown=true', ime):
        adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')


def request(path, body=None, token=None):
    headers = {'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = f'Bearer {token}'
    req = urllib.request.Request('http://127.0.0.1:3000/erp-picklist-test/api/mobile/' + path,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers=headers)
    with urllib.request.urlopen(req, timeout=10) as response:
        return json.load(response)


def main():
    password = open(sys.argv[1], encoding='utf-8').read().strip()
    if not password or not re.fullmatch(r'[0-9a-f]+', password):
        raise AssertionError('Expected generated hexadecimal QA password')
    # Resolve the launch activity from the installed APK, without hard-coding its application ID.
    packages = adb('shell', 'pm', 'list', 'packages').splitlines()
    matches = [p.removeprefix('package:').strip() for p in packages if 'fuelme' in p.lower()]
    if len(matches) != 1:
        raise AssertionError(f'Expected one FuelMe package, found {matches}')
    # Simulate a user who denied camera access on this disposable emulator.
    adb('shell', 'pm', 'set-permission-flags', matches[0], 'android.permission.CAMERA', 'user-fixed')
    adb('shell', 'am', 'start', '-W', '-n', matches[0] + '/.MainActivity')
    time.sleep(4)
    enter('Geslo', password)
    tap('Prijava')
    find('Inventura')
    tap('Skeniraj kodo')
    find('Dostop do kamere ni dovoljen')
    tap('Vnesi ročno')
    find('Poišči izdelek')
    enter('EAN koda', '0209990000001')
    tap('Poišči izdelek')
    find('Testna voda')
    # The suggested matching product is selected by the app. Scroll to the form.
    size = adb('shell', 'wm', 'size')
    width, height = map(int, re.findall(r'(\d+)x(\d+)', size)[-1])
    adb('shell', 'input', 'swipe', str(width // 2), str(height * 4 // 5),
        str(width // 2), str(height // 3), '500')
    enter('Rok uporabe', '2031-05-01')
    enter('Prešteta količina', '7')
    tap('Preglej popis')
    find('Pregled popisa')
    find('Testna voda')
    find('Prej: 5')
    find('Prešteto: 7')
    find('Razlika: 2')
    tap('Potrdi popis')
    find('Trenutno stanje po izdelkih')
    token = request('login', {'password': password})['token']
    lines = request('stock', token=token)['lines']
    matching = [line for line in lines if line['productId'] == 'P001' and line['expiry'] == '2031-05-01']
    if len(matching) != 1 or matching[0]['pieces'] != 7:
        raise AssertionError(f'Unexpected confirmed stock: {matching}')
    find('Testna voda')
    find('7 kos')
    print('Manual EAN preview and confirmation succeeded; stock is 7.')


if __name__ == '__main__':
    main()
