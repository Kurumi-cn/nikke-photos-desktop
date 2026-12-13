"""Small deterministic image helpers for the supported 1920x1080 layout."""
import re
import random
import unicodedata
from pathlib import Path
import numpy as np
from PIL import Image
from collection_roster import search_term

ASSETS=Path(__file__).resolve().parent/'resource/image/collection'
LAYOUT_SIZE = (1920, 1080)
COLLECTION_SIZES = (LAYOUT_SIZE, (2560, 1440))

def navigation_frame(raw):
    if raw is None or raw.shape[1::-1] == LAYOUT_SIZE:
        return raw
    if raw.shape[1::-1] not in COLLECTION_SIZES:
        width, height = raw.shape[1::-1]
        raise RuntimeError(f'当前游戏客户区为 {width}×{height}，装备采集支持 1920×1080 和 2560×1440')
    # Resampling filters each channel independently and preserves BGR order.
    return np.asarray(Image.fromarray(raw).resize(LAYOUT_SIZE, Image.Resampling.LANCZOS))

HOME_BUTTON = np.asarray(Image.open(ASSETS/'home-button.png').convert('RGB'), dtype=np.int16)[:,:,::-1]
BACK_BUTTON = np.asarray(Image.open(ASSETS/'nav-back.png').convert('RGB'), dtype=np.int16)[:,:,::-1]
COLLECTIBLE_TOGGLE_BOXES = ([18,893,58,31], [18,932,58,31])
COLLECTIBLE_LABEL = np.asarray(Image.open(ASSETS/'collectible-label.png').convert('RGB'))[:,:,::-1]
DETAIL_ATTRIBUTES = np.asarray(Image.open(ASSETS/'detail-attributes.png').convert('RGB'))[:,:,::-1]
SEARCH_GLYPH = np.asarray(Image.open(ASSETS/'search.png').convert('RGB'))[10:43,14:49].min(axis=2,keepdims=True)>205

def active_nav_button(image, box, template):
    # Shape matching alone also finds the button behind a dimmed modal.
    x,y,w,h = box
    return np.abs(image[y:y+h,x:x+w] - template).mean() <= 14

def normalized_name(text):
    return re.sub(r'[^\u3400-\u9fffA-Za-z0-9]','',text).lower()

def search_query_matches(target, texts):
    """Exact complete input, allowing OCR spacing/width and a trailing caret only.

    Deliberately stricter than character-card fragment matching: partial names,
    duplicate input, changed qualifiers and clear-button letters must fail.
    OCR callers pass threshold-filtered text from the input-only ROI.
    """
    def canonical(text):
        return re.sub(r'\s+', '', unicodedata.normalize('NFKC', text)).casefold()
    expected = canonical(target)
    actual = canonical(''.join(texts))
    if actual.endswith('|'):
        actual = actual[:-1]
    return bool(expected) and actual == expected

def name_fragment_matches(target,text):
    target=normalized_name(target);text=normalized_name(text)
    if len(target)==1:return text==target
    variants=[text,text[1:],text[:-1]]
    return any(len(v)>=2 and (v in target or target in v) for v in variants)

def safe_point(box,rng=None):
    x,y,w,h=box
    if not all(np.isfinite(v) for v in box) or w<2 or h<2 or x<0 or y<0 or x+w>1920 or y+h>1080:
        raise ValueError('点击目标框无效')
    rng=rng or random.SystemRandom()
    return round(rng.uniform(x+w*.25,x+w*.75)),round(rng.uniform(y+h*.25,y+h*.75))

def template_score(image,template):
    """NCC of a small RGB template over a tightly bounded icon ROI."""
    if image.shape[0]<template.shape[0] or image.shape[1]<template.shape[1]:return -1
    a=np.mean(image.astype(np.float32),axis=2)
    b=np.mean(template.astype(np.float32),axis=2);b=b-b.mean()
    windows=np.lib.stride_tricks.sliding_window_view(a,b.shape)
    centered=windows-windows.mean(axis=(-2,-1),keepdims=True)
    denominator=np.sqrt(np.sum(centered**2,axis=(-2,-1))*np.sum(b**2))
    scores=np.sum(centered*b,axis=(-2,-1))/np.maximum(denominator,1)
    return float(scores.max())

def list_toolbar_visible(image,white=205):
    # The search and burst buttons turn blue when selected. Only their white strokes stay fixed.
    search=image[198:241,681:728].min(axis=2,keepdims=True)>white
    if template_score(search,SEARCH_GLYPH)<.85:return False
    hits=0
    for stage,center in enumerate((769,835,901),1):
        # Count vertical strokes away from the shared top and bottom serifs of I, II and III.
        strip=image[214:225,center-15:center+15].min(axis=2)>white
        strokes=strip.mean(axis=0)>.8
        edges=np.flatnonzero(np.diff(strokes,prepend=False,append=False))
        widths=edges[1::2]-edges[::2]
        if len(widths)==stage and np.all((widths>=2)&(widths<=6)):
            hits+=1
    return hits>=2

BURST_CENTERS=(772,838,904)

def list_filters(image):
    # The open menu dims the toolbar. Check the reset arrow, two label glyphs,
    # white gap and the row of sort buttons before accepting the dimmed icons.
    def dark(x,y,w,h):
        return (image[y:y+h,x:x+w].max(axis=2)<160).mean()
    menu=(.12<dark(1161,244,20,18)<.4 and .18<dark(1201,244,32,18)<.6
          and image[240:265,1183:1198].min()>205 and dark(850,314,395,34)>.45)
    white=165 if menu else 205
    if not list_toolbar_visible(image,white):return None
    # Only the funnel icon and its background are invariant across sort orders.
    funnel=image[207:232,1078:1100].min(axis=2)>white
    if not 40<funnel.sum()<220:return None
    selected=[]
    for x in (*BURST_CENTERS,1090):
        b,g,r=np.median(image[205:231,x-16:x+16],axis=(0,1))
        if b>(170 if menu else 210) and g>120 and r<75:selected.append(True)
        elif 25<min(b,g,r) and max(b,g,r)<110 and max(b,g,r)-min(b,g,r)<25:selected.append(False)
        else:return None
    return menu,tuple(i for i,on in enumerate(selected[:3],1) if on),selected[3]

def _collectible_switch(image, box, enabled):
    x,y,_,_=box
    # Sample both ends inside the track, away from the rounded border and the moving edge.
    left=image[y+9:y+22,x+8:x+22]
    right=image[y+9:y+22,x+35:x+49]
    thumb,track=(right,left) if enabled else (left,right)
    if (thumb.min(axis=2)>225).mean()<.9:return False
    b,g,r=track.transpose(2,0,1)
    color=((b>210)&(g>140)&(g<205)&(r<65)) if enabled else (
        (track.min(axis=2)>35)&(track.max(axis=2)<120)&(np.ptp(track,axis=2)<20))
    return bool(color.mean()>=.9)

def collectible_controls(image, upper_on):
    if image is None or image.shape[:2]!=(1080,1920):return False
    upper,lower=COLLECTIBLE_TOGGLE_BOXES
    return (_collectible_switch(image,upper,upper_on) and _collectible_switch(image,lower,True)
            and template_score(image[221:237,29:72],COLLECTIBLE_LABEL)>=.9)

def detail_attributes_visible(image):
    # Only fixed row icons and labels; the numerical values and selected equipment tab are outside the crop.
    return template_score(image[438:511,1596:1686],DETAIL_ATTRIBUTES)>=.86

def element(image,box):
    x,y,w,h=map(int,box);rgb=image[y:y+h,x:x+w,::-1].astype(np.int16)
    maximum=rgb.max(axis=2);minimum=rgb.min(axis=2)
    mask=(maximum-minimum>55)&(maximum>80)
    if mask.sum()<8:return None
    r,g,b=np.median(rgb[mask],axis=0)
    if g>r*1.3 and g>b*1.15:return 'Wind'
    if b>r*1.4 and b>g*1.05:return 'Water'
    if r>b*1.5 and g>b*1.2 and r>g*1.1:return 'Iron'
    if r>b*1.7 and r>g*1.6:return 'Fire'
    if r>g*1.5 and b>g*1.5:return 'Electronic'
    return None

def popup_surface_ready(image):
    """Blank modal margins must be opaque, not the character underneath."""
    if image is None or image.shape[:2]!=(1080,1920):return False
    for x in (704,1204):
        strip=image[180:900:4,x:x+10]
        if np.median(strip)<225 or np.percentile(strip,10)<215:return False
    return True

def popup_signature(image):
    # Restrict comparison to the modal; the animated character outside it is
    # irrelevant. Subsampling makes this much cheaper than another OCR pass.
    # A changing digit can disappear in the full-panel average. Include the
    # level badge and the name/value columns, excluding the animated locks.
    return (image[95:935:5,725:1195:5].astype(np.int16),
            image[145:313:2,870:990:2].astype(np.int16),
            image[573:933:2,726:1134:2].astype(np.int16))

def popup_unchanged(previous,current):
    delta=np.abs(current[0]-previous[0])
    if delta.mean()>1.5 or (delta>12).mean()>.02:return False
    for before,after in zip(previous[1:],current[1:]):
        changed=np.abs(after-before).max(axis=2)>28
        if changed.reshape(len(changed)//12,12,-1,12).sum(axis=(1,3)).max()>10:return False
    return True

BURSTS={name:np.asarray(Image.open(ASSETS/('burst-'+name+'.png')).convert('RGB'))[:,:,::-1] for name in ['Step1','Step2','Step3','AllStep']}

# 16×16 dark strokes inside the second badge, without its common hexagon.
# Both Rapunzel cards are Iron / Step1, and the variant's caption scrolls.
RAPUNZEL_BADGES = {
    code: np.unpackbits(np.frombuffer(bytes.fromhex(bits), dtype=np.uint8)).reshape(16,16,1)
    for code,bits in {
        '5040': '0000000000000000300c1838000019300180183000001838300c000000000000',
        '5123': '0000000003c00cb018885415e005a087b3cfa085e005541518880eb003c00000',
    }.items()
}

def rapunzel_badge(image,box):
    x,y,_,_=box
    icon=image[y+36:y+63,x+4:x+31]
    ink=(icon.mean(axis=2,keepdims=True)<190)
    (score,code),(second,_)=sorted(((template_score(ink,t),c) for c,t in RAPUNZEL_BADGES.items()),reverse=True)
    if score>=.76 and score-second>=.15:return code

def card_geometry_present(image,x,y,gray=None):
    """Recognize the card frame, independently of portrait color or texture."""
    if image is None or image.shape[:2]!=(1080,1920):return False
    if gray is None:gray=image.mean(axis=2)
    # Compare three continuous frame edges with the nearby canvas. Multiple
    # samples across each edge tolerate the supported layout's small offsets.
    surrounding=np.concatenate((gray[y+24:y+194,x-9:x-3].ravel(),gray[y+24:y+194,x+133:x+140].ravel()))
    threshold=float(np.percentile(surrounding,75))-20
    left=(gray[y+20:y+200,x-1:x+6]<threshold).mean(axis=0).max()
    right=(gray[y+20:y+200,x+122:x+130]<threshold).mean(axis=0).max()
    bottom=(gray[y+207:y+219,x+12:x+116]<threshold).mean(axis=1).max()
    return min(float(left),float(right),float(bottom))>=.8


def popup_outside_box(close_box):
    """Blank overlay corridor, separate from the modal and detail controls."""
    x,y,w,h=close_box
    box=[x+w+90,y+h+220,160,260]
    bx,by,bw,bh=box
    if bx<1260 or bx+bw>1470 or by<250 or by+bh>750:return None
    return box


def candidates(image,details=True):
    if image is None or image.shape[:2]!=(1080,1920):return []
    gray=image.mean(axis=2)
    found=[]
    for row in range(2):
        y=389+252*row
        for column in range(12):
            x=80+149*column
            if not card_geometry_present(image,x,y,gray):continue
            if not details:
                found.append({'box':[x,y,128,218]});continue
            icon=image[y+54:y+100,x:x+39]
            ranks=sorted([(template_score(icon,t),name) for name,t in BURSTS.items()],reverse=True)
            burst=ranks[0][1] if ranks[0][0]>.76 and ranks[0][0]-ranks[1][0]>.025 else None
            found.append({'box':[x,y,128,218],'element':element(image,[x+2,y,30,31]),'burst':burst,'burstScores':ranks})
    return found

def icons_fit(item, character):
    if item.get('variantCode') and item['variantCode']!=character['nameCode']:return False
    element=item.get('element')
    if element=='Electric':element='Electronic'
    expected=character['element']
    if expected=='Electric':expected='Electronic'
    return (element is None or element==expected) and item.get('burst') in (None,character['use_burst_skill'])


def needs_card_name(item, character):
    return icons_fit(item,character) and any(icons_fit(item,other) for other in character['searchAlternatives'])


def choose_candidate(items,character):
    if character.get('searchAlternatives'):
        confirmed=[]
        for item in items:
            if not icons_fit(item,character):continue
            if needs_card_name(item,character):
                if not search_query_matches(search_term(character),[item.get('name','')]):continue
                reason='exact-card-name'
            else:
                reason='distinct-variant-icons'
            confirmed.append((item,reason))
        if len(confirmed)==1:return confirmed[0]
        raise RuntimeError('检索名可匹配多个角色，当前卡片无法唯一确认目标，请核对截图')
    if len(items)==1:return items[0], 'unique-query-result'
    canonical=lambda value:'Electronic' if value in ('Electric','Electronic') else value
    matching_element=[item for item in items if canonical(item.get('element'))==canonical(character['element'])]
    matches=[item for item in matching_element if item.get('burst')==character['use_burst_skill']]
    if len(matches)==1:return matches[0], 'element-and-burst'
    if len(matching_element)==1 and all(item.get('element') for item in items) and matching_element[0].get('burst') in (None,character['use_burst_skill']):
        return matching_element[0], 'unique-element'
    exact=[item for item in matching_element if normalized_name(item.get('name',''))==normalized_name(character['nameCn']) and (item.get('burst') in (None,character['use_burst_skill']))]
    if len(exact)==1:return exact[0], 'exact-name-and-element'
    raise RuntimeError('搜索候选无法唯一确认，不默认点击第一名')
