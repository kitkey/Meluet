"""Limit attachments before decoding. Browsers only receive the corresponding type."""
import base64,binascii,re

from language import tr

TYPES = {'local-clip':('video/mp4','video/webm'),'local-pdf':('application/pdf',),'local-gif':('image/gif',)}

def validate_attachment(obj, fail):
    data=obj.get('src')
    if not isinstance(data,str) or len(data)>1398200:
        fail(tr('Embed a file no larger than 1 MiB.', 'Допустим встроенный файл до 1 МиБ.'))
    header,sep,body=data.partition(',')
    if not sep or header not in ('data:'+kind+';base64' for kind in TYPES[obj['shape']]):
        fail(tr('Unsupported file format.', 'Недопустимый формат файла.'))
    try:
        raw=base64.b64decode(body,validate=True)
    except (ValueError,binascii.Error):
        fail(tr('The file data is corrupt.', 'Данные файла повреждены.'))
    if not 12<=len(raw)<=1048576:
        fail(tr('Files must be between 12 bytes and 1 MiB.', 'Размер файла должен быть от 12 байт до 1 МиБ.'))
    actual=header[5:-7]
    if not ((actual=='video/mp4' and raw[4:8]==b'ftyp') or
            (actual=='video/webm' and raw.startswith(b'\x1aE\xdf\xa3') and b'webm' in raw[:256].lower()) or
            (actual=='image/gif' and raw.startswith((b'GIF87a',b'GIF89a')) and
             0<int.from_bytes(raw[6:8],'little')*int.from_bytes(raw[8:10],'little')<=16000000) or
            (actual=='application/pdf' and raw.startswith(b'%PDF-') and b'%%EOF' in raw[-1024:])):
        fail(tr('The file contents do not match the specified format.', 'Содержимое не совпадает с форматом файла.'))
