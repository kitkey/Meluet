"""Conservative text layout inside diamond/ellipse silhouettes (pure stdlib).

The result uses ordinary editable text/newlines and dimensions; both existing
canvas and SVG renderers centre those lines without adding a new schema field.
"""
import math
import unicodedata
import textwrap


def glyph_units(char):
    if char.isspace():return .36
    if unicodedata.east_asian_width(char) in ('W','F'):return 1.15
    if char in 'WM@%ЖШЩЮ':return 1.05
    if char.isupper():return .86
    if 'a'<=char<='z':return .68
    if char.isnumeric():return .68
    if char.isalpha():return .72
    return .58


def clusters(word):
    groups=[]
    for char in word:
        if groups and (unicodedata.combining(char) or char in '\ufe0e\ufe0f\u200d' or groups[-1].endswith('\u200d')):
            groups[-1]+=char
        else:groups.append(char)
    return groups


def silhouette_layout(text,shape,size=16):
    if shape not in ('diamond','ellipse'):
        lines=textwrap.wrap(text,20,break_long_words=True)
        return 244,max(76,len(lines)*24+32),'\n'.join(lines)
    width,fw,fh=(384,.58,.34) if shape=='diamond' else (336,.64,.64)
    measure=lambda value:sum(glyph_units(c) for c in value)*size
    capacity=width*fw
    # The SVG renderer also has a character-count safety wrap. Stay below its
    # capacity even for combining marks and very narrow glyphs.
    max_chars=max(1,int((width-24)/(size*.56))-1)
    fits=lambda value:len(value)<=max_chars and measure(value)<=capacity
    lines=[]
    for paragraph in text.split('\n'):
        current=''
        for word in paragraph.split():
            if current and fits(current+' '+word):current+=' '+word;continue
            if current:lines.append(current);current=''
            for cluster in clusters(word):
                if current and not fits(current+cluster):lines.append(current);current=''
                current+=cluster
        lines.append(current)
    height=max(96,math.ceil((len(lines)*size*1.3+24)/fh))
    return width,height,'\n'.join(lines)
