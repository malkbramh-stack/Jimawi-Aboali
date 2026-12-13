#!/usr/bin/env python3
"""
مولّد فيديوهات شرح التمارين — فيديو خاص لكل تمرين
يرسم الجهاز المذكور في اسم التمرين (بار، دمبل، كيبل، ماكينة...)
بناءً على نفس منطق الحركة في index.html.
"""
import math
import os
import re

from PIL import Image, ImageDraw
import imageio.v3 as iio

W, H = 640, 352  # 16-divisible
FPS = 24
DURATION = 3.0
N_FRAMES = int(FPS * DURATION)
OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "videos", "exercises")

BG = (7, 13, 25)
SKY = (56, 189, 248)
GREEN = (34, 197, 94)
WHITE = (248, 250, 252)
GRAY = (148, 163, 184)
DGRAY = (71, 85, 105)
RED = (239, 68, 68)
ORANGE = (245, 158, 11)
STEEL = (100, 116, 139)
CABLE = (203, 213, 225)

CX = W // 2

# ---------------------------------------------------------------- specs
# rig: كيف يُرسم الجهاز + pose
# STAND_DB   : واقف + دمبلات
# STAND_BB   : واقف + بار (hold: low | shoulder | curl)
# STAND_EZ   : واقف + بار زاوي
# PULLUP     : حديد سحب علوي ثابت
# DIP        : حديد دبس (بارين متوازيين)
# CABLE      : عمود كيبل (level: high | low)
# LAT        : ماكينة سحب علوي (جالس)
# ROWM       : ماكينة سحب/منشار (جالس)
# CHEST      : ماكينة تجميع صدر (angle: flat | incline | decline)
# PEC        : ماكينة فراشة
# LEGPRESS / LEGEXT / LEGCURL : ماكينات أرجل (جانبي)
# CALF_SEAT / CALF_STAND      : ماكينات سمانة
# LIE_BB / LIE_DB             : الاستلقاء على بنج (angle: flat | incline | decline)

SPECS = {
    "2 بار": ("dips", "DIP", {}),
    "أكتاف بار": ("overhead", "STAND_BB", {"hold": "curl"}),
    "ارتكاز دمبل": ("tricepskick", "STAND_DB", {}),
    "ارتكاز كيبل": ("tricepskick", "CABLE", {"level": "low"}),
    "اسكوات": ("squat", "STAND_BB", {"hold": "shoulder"}),
    "بار بنج عالي": ("press", "LIE_BB", {"angle": "incline"}),
    "بار زاوية": ("curl", "STAND_EZ", {}),
    "بار سحب": ("pullup", "PULLUP", {}),
    "بار فلات": ("press", "LIE_BB", {"angle": "flat"}),
    "بار واسع": ("pulldown", "LAT", {"grip": "wide"}),
    "باي بار": ("curl", "STAND_BB", {"hold": "curl"}),
    "باي تبادل دمبل": ("curlalt", "STAND_DB", {}),
    "بنج فلات": ("press", "LIE_BB", {"angle": "flat"}),
    "بول أوفر": ("pullover", "LIE_DB", {"angle": "flat"}),
    "تجميع بنج فلات": ("press", "CHEST", {"angle": "flat"}),
    "تجميع جانبي": ("overhead", "CHEST", {"angle": "flat"}),
    "تجميع عالي": ("press", "CHEST", {"angle": "incline"}),
    "تجميع فلات": ("press", "CHEST", {"angle": "flat"}),
    "تجميع مقلوب": ("press", "CHEST", {"angle": "decline"}),
    "تراي بار": ("tricepspush", "CABLE", {"level": "high"}),
    "تراي حبل": ("tricepspush", "CABLE", {"level": "high"}),
    "تراي زاوية": ("tricepspush", "CABLE", {"level": "high"}),
    "تراي غطس": ("dips", "DIP", {}),
    "تراي فرنساوي": ("tricepsover", "LIE_BB", {"angle": "flat"}),
    "تراي كيبل": ("tricepspush", "CABLE", {"level": "high"}),
    "تراي مسطرة": ("tricepspush", "CABLE", {"level": "high"}),
    "ترايسبس بار": ("tricepspush", "CABLE", {"level": "high"}),
    "ترايسبس دمبل": ("tricepsover", "STAND_DB", {}),
    "تفتيح عالي": ("flylying", "LIE_DB", {"angle": "incline"}),
    "تفتيح مقلوب": ("flylying", "LIE_DB", {"angle": "decline"}),
    "خلفية رجل": ("legcurl", "LEGCURL", {}),
    "دفع": ("legpress", "LEGPRESS", {}),
    "دمبل تحطيم": ("curl", "STAND_DB", {}),
    "رفرفة جانبي": ("raise", "STAND_DB", {}),
    "رفرفة خلفي دمبل": ("rearraise", "STAND_DB", {}),
    "رفرفة خلفي كتف": ("rearraise", "CABLE", {"level": "high"}),
    "ريست": ("wrist", "STAND_BB", {"hold": "low"}),
    "ريست + بار مقلوب": ("curl", "STAND_BB", {"hold": "curl"}),
    "سحب جالس": ("row", "ROWM", {}),
    "سحب حبل خلفي": ("row", "CABLE", {"level": "high"}),
    "سحب عالي": ("pulldown", "LAT", {"grip": "wide"}),
    "سحب عالي ضيق": ("pulldown", "LAT", {"grip": "close"}),
    "سمانة": ("calf", "CALF_STAND", {}),
    "سمانة جالس": ("calf", "CALF_SEAT", {}),
    "سمانة واقف": ("calf", "CALF_STAND", {}),
    "شاكوش": ("shrug", "STAND_BB", {"hold": "low"}),
    "ضمة دمبل": ("squat", "STAND_DB", {}),
    "فراشة": ("flyfront", "PEC", {}),
    "فراشة خلفي": ("rearraise", "PEC", {}),
    "قطنية": ("pulldown", "CABLE", {"level": "high"}),
    "منشار": ("row", "ROWM", {}),
}


# ---------------------------------------------------------------- helpers
def head(d, x, y, r=13):
    d.ellipse([x - r, y - r, x + r, y + r], fill=WHITE)


def torso(d, x1, y1, x2, y2, color=GREEN, w=26):
    d.polygon([(x1 - w, y1), (x1 + w, y1), (x2 + 16, y2), (x2 - 16, y2)], fill=color)


def legs_stand(d, cx, hip_y, foot_y):
    d.line([(cx - 14, hip_y), (cx - 20, foot_y)], fill=GRAY, width=10)
    d.line([(cx + 14, hip_y), (cx + 20, foot_y)], fill=GRAY, width=10)


def arm(d, sx, sy, ex, ey, hx, hy, color):
    d.line([(sx, sy), (ex, ey), (hx, hy)], fill=color, width=8)


def dumbbell(d, x, y, color=RED, vertical=False):
    d.rectangle([x - 14, y - 3, x + 14, y + 3], fill=(226, 232, 240))
    if vertical:
        d.rectangle([x - 3, y - 16, x + 3, y + 16], fill=color)
        d.rectangle([x - 9, y - 16, x + 9, y - 10], fill=color)
        d.rectangle([x - 9, y + 10, x + 9, y + 16], fill=color)
    else:
        d.rectangle([x - 16, y - 9, x - 10, y + 9], fill=color)
        d.rectangle([x + 10, y - 9, x + 16, y + 9], fill=color)


def bar_between(d, x1, y1, x2, y2, plates=True):
    d.line([(x1, y1), (x2, y2)], fill=(226, 232, 240), width=6)
    if plates:
        for x, y in ((x1, y1), (x2, y2)):
            d.ellipse([x - 13, y - 20, x + 13, y + 20], fill=STEEL)
            d.ellipse([x - 6, y - 12, x + 6, y + 12], fill=(148, 163, 184))


def weight_stack(d, x, y0, y1, n=6):
    h = (y1 - y0) / n
    for i in range(n):
        yy = y0 + i * h
        d.rectangle([x, yy, x + 44, yy + h - 4], fill=DGRAY)
    d.line([(x + 22, y0 - 16), (x + 22, y1)], fill=GRAY, width=4)


def cable_frame(d, level="high"):
    """عمود كيبل + بكرة + رصيف أوزان على اليمين"""
    d.line([(W - 60, 40), (W - 60, 320)], fill=DGRAY, width=8)
    py = 62 if level == "high" else 300
    d.ellipse([W - 70, py - 10, W - 50, py + 10], fill=GRAY)
    weight_stack(d, W - 130, 110 if level == "high" else 150, 300)


def cable_line(d, hx, hy, level="high"):
    py = 62 if level == "high" else 300
    d.line([(hx, hy), (W - 60, py)], fill=CABLE, width=3)


def pullup_rig(d):
    d.line([(CX - 130, 70), (CX - 130, 320)], fill=DGRAY, width=9)
    d.line([(CX + 130, 70), (CX + 130, 320)], fill=DGRAY, width=9)
    d.line([(CX - 140, 70), (CX + 140, 70)], fill=STEEL, width=9)


def dip_rig(d):
    d.line([(CX - 95, 120), (CX - 95, 320)], fill=DGRAY, width=8)
    d.line([(CX + 95, 120), (CX + 95, 320)], fill=DGRAY, width=8)
    d.line([(CX - 115, 120), (CX - 75, 120)], fill=STEEL, width=8)
    d.line([(CX + 75, 120), (CX + 115, 120)], fill=STEEL, width=8)


def bench_side(d, angle="flat"):
    """بنج جانبي — incline: الطرف الأيسر (الرأس) أعلى"""
    if angle == "incline":
        d.polygon([(150, 210), (470, 262), (470, 278), (150, 226)], fill=(51, 65, 85))
        d.line([(430, 278), (430, 330)], fill=DGRAY, width=9)
        d.line([(200, 226), (200, 330)], fill=DGRAY, width=9)
    elif angle == "decline":
        d.polygon([(150, 262), (470, 210), (470, 226), (150, 278)], fill=(51, 65, 85))
        d.line([(430, 226), (430, 330)], fill=DGRAY, width=9)
        d.line([(200, 278), (200, 330)], fill=DGRAY, width=9)
    else:
        d.rectangle([150, 246, 470, 264], fill=(51, 65, 85))
        d.line([(195, 264), (195, 330)], fill=DGRAY, width=9)
        d.line([(425, 264), (425, 330)], fill=DGRAY, width=9)


def machine_seat_front(d):
    """مقعد ماكينة أمامي + رصيف أوزان يمين"""
    d.rectangle([CX - 70, 268, CX + 70, 288], fill=(51, 65, 85))  # مقعد
    d.rectangle([CX + 40, 150, CX + 66, 272], fill=DGRAY)  # ظهر
    weight_stack(d, W - 130, 120, 300)
    d.line([(W - 60, 50), (W - 60, 320)], fill=DGRAY, width=7)


def leg_machine_side(d, kind):
    """ماكينة أرجل جانبية: مقعد + ظهر + منصة/مسند"""
    d.rectangle([290, 238, 450, 256], fill=(51, 65, 85))  # مقعد
    d.polygon([(430, 238), (470, 160), (486, 168), (450, 244)], fill=DGRAY)  # ظهر مائل
    d.line([(330, 256), (330, 330)], fill=DGRAY, width=9)
    d.line([(440, 256), (440, 330)], fill=DGRAY, width=9)
    if kind == "legpress":
        d.rectangle([195, 170, 225, 320], fill=STEEL)  # منصة
    elif kind == "legext":
        d.rectangle([195, 250, 260, 274], fill=STEEL)  # مسند ساق
    else:  # legcurl
        d.rectangle([240, 288, 320, 312], fill=STEEL)  # مسند أسفل


# ---------------------------------------------------------------- poses
def standing_figure(d, sh_y=150, hip_y=210, foot_y=300):
    head(d, CX, sh_y - 22)
    torso(d, CX, sh_y, CX, hip_y)
    legs_stand(d, CX, hip_y, foot_y)


def draw_stand_anim(d, anim, p, rig, opt):
    sh, hip = 150, 210
    if rig == "STAND_BB" and opt.get("hold") == "shoulder":
        # سكوات بالبار على الكتفين
        drop = p * 30
        sh, hip = 150 + drop, 210 + drop
        standing_figure(d, sh, hip, 300)
        ks = 16 + p * 14
        d.line([(CX - 14, hip), (CX - ks, 248), (CX - 20, 300)], fill=GRAY, width=10)
        d.line([(CX + 14, hip), (CX + ks, 248), (CX + 20, 300)], fill=GRAY, width=10)
        bar_between(d, CX - 72, sh - 8, CX + 72, sh - 8)
        arm(d, CX - 26, sh + 4, CX - 52, sh + 18, CX - 62, sh - 4, SKY)
        arm(d, CX + 26, sh + 4, CX + 52, sh + 18, CX + 62, sh - 4, GREEN)
        return

    standing_figure(d, sh, hip, 300)

    if anim == "pulldown":  # مع LAT/CABLE يُرسم بعدها
        hy = 85 + p * 55
        arm(d, CX - 26, sh + 4, CX - 55, hy + 18, CX - 75, hy, SKY)
        arm(d, CX + 26, sh + 4, CX + 55, hy + 18, CX + 75, hy, GREEN)
        return
    if anim == "pullup":
        # اليدين ثابتتان على الحديد والجسم يصعد
        rise = p * 42
        d.line([(CX - 130, 70), (CX - 130, 320)], fill=DGRAY, width=9)
        d.line([(CX + 130, 70), (CX + 130, 320)], fill=DGRAY, width=9)
        d.line([(CX - 140, 70), (CX + 140, 70)], fill=STEEL, width=9)
        sh2, hip2 = sh - rise, hip - rise
        head(d, CX, sh2 - 22)
        torso(d, CX, sh2, CX, hip2)
        d.line([(CX - 14, hip2), (CX - 22, 292 - rise * 0.6)], fill=GRAY, width=10)
        d.line([(CX + 14, hip2), (CX + 22, 292 - rise * 0.6)], fill=GRAY, width=10)
        arm(d, CX - 26, sh2 + 4, CX - 45, 95, CX - 60, 74, SKY)
        arm(d, CX + 26, sh2 + 4, CX + 45, 95, CX + 60, 74, GREEN)
        return
    if anim == "row":
        hx = 105 - p * 55
        hy = sh + 35
        arm(d, CX - 26, sh + 4, CX - 50, hy - 10, CX - hx, hy, SKY)
        arm(d, CX + 26, sh + 4, CX + 50, hy - 10, CX + hx, hy, GREEN)
        return
    if anim in ("press", "overhead"):
        hy = (75 if anim == "overhead" else 115) + (1 - p) * 45
        arm(d, CX - 26, sh + 4, CX - 50, sh + 30, CX - 55, hy, SKY)
        arm(d, CX + 26, sh + 4, CX + 50, sh + 30, CX + 55, hy, GREEN)
        return
    if anim in ("flyfront", "flylying"):
        sp = 35 + p * 45
        arm(d, CX - 26, sh + 4, CX - 45, sh + 22, CX - sp, sh + 12, SKY)
        arm(d, CX + 26, sh + 4, CX + 45, sh + 22, CX + sp, sh + 12, GREEN)
        return
    if anim in ("raise", "rearraise"):
        hy = sh + 55 - p * 50
        hx = 35 + p * 45
        arm(d, CX - 26, sh + 4, CX - 40, sh + 30, CX - hx, hy, SKY)
        arm(d, CX + 26, sh + 4, CX + 40, sh + 30, CX + hx, hy, GREEN)
        return
    if anim in ("squat", "legpress", "legext", "legcurl"):
        drop = p * 30
        sh2, hip2 = sh + drop, hip + drop
        head(d, CX, sh2 - 22)
        torso(d, CX, sh2, CX, hip2)
        ks = 16 + p * 14
        d.line([(CX - 14, hip2), (CX - ks, 248), (CX - 20, 300)], fill=GRAY, width=10)
        d.line([(CX + 14, hip2), (CX + ks, 248), (CX + 20, 300)], fill=GRAY, width=10)
        arm(d, CX - 26, sh2 + 4, CX - 40, sh2 + 35, CX - 38, sh2 + 60, SKY)
        arm(d, CX + 26, sh2 + 4, CX + 40, sh2 + 35, CX + 38, sh2 + 60, GREEN)
        if anim == "squat" and rig == "STAND_DB":
            dumbbell(d, CX, sh2 + 48, RED, vertical=True)  # ضمة دمبل أمام الصدر
        return
    if anim == "calf":
        rise = p * 14
        sh2, hip2 = sh - rise, hip - rise
        head(d, CX, sh2 - 22)
        torso(d, CX, sh2, CX, hip2)
        d.line([(CX - 14, hip2), (CX - 18, 250 - rise), (CX - 20, 300)], fill=GRAY, width=10)
        d.line([(CX + 14, hip2), (CX + 18, 250 - rise), (CX + 20, 300)], fill=GRAY, width=10)
        arm(d, CX - 26, sh2 + 4, CX - 34, sh2 + 40, CX - 34, sh2 + 72, SKY)
        arm(d, CX + 26, sh2 + 4, CX + 34, sh2 + 40, CX + 34, sh2 + 72, GREEN)
        return
    if anim in ("tricepspush", "tricepsover", "tricepskick"):
        ext = (1 - p) if anim == "tricepsover" else p
        if anim == "tricepskick":
            hx = 45 + ext * 45
            arm(d, CX - 26, sh + 4, CX - 45, sh + 30, CX - hx, sh + 20, SKY)
            arm(d, CX + 26, sh + 4, CX + 45, sh + 30, CX + hx, sh + 20, GREEN)
        elif anim == "tricepsover":
            hy = 80 + ext * 55
            arm(d, CX - 26, sh + 4, CX - 40, sh - 5, CX - 30, hy, SKY)
            arm(d, CX + 26, sh + 4, CX + 40, sh - 5, CX + 30, hy, GREEN)
        else:
            hy = sh + 15 + (1 - ext) * 45
            arm(d, CX - 26, sh + 4, CX - 42, sh + 30, CX - 42, hy, SKY)
            arm(d, CX + 26, sh + 4, CX + 42, sh + 30, CX + 42, hy, GREEN)
        return
    if anim == "shrug":
        rise = p * 16
        sh2 = sh - rise
        head(d, CX, sh2 - 24 + rise * 0.4)
        torso(d, CX, sh2, CX, hip)
        legs_stand(d, CX, hip, 300)
        arm(d, CX - 26, sh2 + 4, CX - 34, sh2 + 40, CX - 34, sh2 + 74, SKY)
        arm(d, CX + 26, sh2 + 4, CX + 34, sh2 + 40, CX + 34, sh2 + 74, GREEN)
        return
    if anim == "wrist":
        curl = p * 25
        arm(d, CX - 26, sh + 4, CX - 48, sh + 45, CX - 48, sh + 45 - curl, SKY)
        arm(d, CX + 26, sh + 4, CX + 48, sh + 45, CX + 48, sh + 45 - curl, GREEN)
        return
    if anim == "dips":
        # مرسوم مع DIP rig في draw_frame
        return
    # curl / curlalt
    lc = p if anim == "curlalt" else max(p, 0.5)
    rc = (1 - p) if anim == "curlalt" else max(1 - p, 0.5)
    both = anim == "curl"  # البار يُمسك باليدان معًا
    if both:
        lc = rc = p
    le_x, le_y = CX - 34, sh + 34
    lh = (le_x + 6, le_y - 8 - lc * 42)
    arm(d, CX - 26, sh + 4, le_x, le_y, lh[0], lh[1], SKY)
    re_x, re_y = CX + 34, sh + 34
    rh = (re_x - 6, re_y - 8 - rc * 42)
    arm(d, CX + 26, sh + 4, re_x, re_y, rh[0], rh[1], GREEN)


def draw_lie_anim(d, p, kind, angle, equip):
    """استلقاء على بنج — kind: press | fly | pullover | skull"""
    bench_side(d, angle)
    # إزاحة حسب الميل
    dy = {"incline": -18, "decline": 14}.get(angle, 0)
    head_x, head_y = 195, 236 + dy
    sh = (245, 238 + dy)
    hip = (395, 250)
    # الرجلان
    d.line([(hip[0], hip[1]), (455, 292)], fill=GRAY, width=10)
    d.line([(455, 292), (485, 330)], fill=GRAY, width=10)
    # الجذع
    d.line([(sh[0], sh[1]), hip], fill=GREEN, width=24)
    head(d, head_x, head_y)

    if kind == "press":
        hy = 236 + dy - p * 88  # من الصدر للأعلى
        ex = sh[0] + 26
        arm(d, sh[0], sh[1], ex, hy + 34, ex - 6, hy, SKY)
        arm(d, sh[0], sh[1], ex + 14, hy + 34, ex + 8, hy, GREEN)
        if equip == "bar":
            bar_between(d, ex - 34, hy, ex + 42, hy, plates=True)
        else:
            dumbbell(d, ex - 6, hy, RED, vertical=True)
            dumbbell(d, ex + 8, hy, ORANGE, vertical=True)
    elif kind == "fly":
        # يفتحان للجانب ثم يلتقيان فوق الصدر
        spread = 10 + p * 62
        hy = 200 + dy + p * 30
        arm(d, sh[0], sh[1], sh[0] + 30, hy + 20, sh[0] + spread, hy, SKY)
        arm(d, sh[0], sh[1], sh[0] + 30, hy + 20, sh[0] + spread + 26, hy + 8, GREEN)
        dumbbell(d, sh[0] + spread, hy, RED, vertical=True)
        dumbbell(d, sh[0] + spread + 26, hy + 8, ORANGE, vertical=True)
    elif kind == "pullover":
        # قوس من خلف الرأس إلى فوق الصدر
        t = p
        hx = 165 + t * 105
        hy = 258 + dy - math.sin(t * math.pi) * 95 - t * 20
        arm(d, sh[0], sh[1], sh[0] - 6, hy + 24, hx, hy, SKY)
        arm(d, sh[0], sh[1], sh[0] + 8, hy + 24, hx + 14, hy + 6, GREEN)
        dumbbell(d, hx + 7, hy + 3, RED, vertical=True)
    elif kind == "skull":
        # المرفق ثابت للأعلى والساعد تنثني خلف الرأس
        ex, ey = sh[0] + 18, 150 + dy
        hx = ex - p * 42
        hy = 150 + dy + p * 78
        arm(d, sh[0], sh[1], ex, ey, hx, hy, SKY)
        arm(d, sh[0], sh[1], ex + 12, ey + 6, hx + 12, hy + 4, GREEN)
        bar_between(d, hx - 20, hy, hx + 34, hy + 4, plates=True)


def draw_seated_lat(d, p, grip):
    """ماكينة سحب علوي: جالس + بار ينزل من أعلى"""
    machine_seat_front(d)
    sh, hip = 178, 262
    head(d, CX - 10, sh - 22)
    torso(d, CX - 10, sh, CX - 10, hip)
    # فخذان ثابتان
    d.line([(CX - 14, hip), (CX - 40, 300)], fill=GRAY, width=10)
    d.line([(CX + 4, hip), (CX - 16, 302)], fill=GRAY, width=10)
    # بار السحب + كابل للبكرة العلوية
    hy = 78 + p * 62
    half = 86 if grip == "wide" else 44
    d.line([(CX - half, hy), (CX + half, hy)], fill=(226, 232, 240), width=6)
    for x in (CX - half, CX + half):
        d.ellipse([x - 8, hy - 14, x + 8, hy + 14], fill=STEEL)
    d.line([(CX, hy), (W - 60, 62)], fill=CABLE, width=3)
    d.line([(W - 60, 62), (W - 60, 110)], fill=CABLE, width=3)
    # الذراعان تسحب
    arm(d, CX - 36, sh + 4, CX - 58, hy + 24, CX - half + 8, hy, SKY)
    arm(d, CX + 16, sh + 4, CX + 40, hy + 24, CX + half - 8, hy, GREEN)


def draw_seated_row(d, p):
    """ماكينة سحب جالس/منشار"""
    machine_seat_front(d)
    sh, hip = 178, 262
    head(d, CX - 10, sh - 22)
    torso(d, CX - 10, sh, CX - 10, hip)
    d.line([(CX - 14, hip), (CX - 44, 302)], fill=GRAY, width=10)
    d.line([(CX + 4, hip), (CX - 18, 304)], fill=GRAY, width=10)
    # مقابض تُسحب للجسم
    hx = CX - 100 + p * 58
    hy = sh + 34
    arm(d, CX - 36, sh + 4, CX - 62, hy - 6, hx, hy, SKY)
    arm(d, CX + 16, sh + 4, CX + 34, hy - 6, hx + 44, hy, GREEN)
    dumbbell(d, hx, hy, RED, vertical=True)
    dumbbell(d, hx + 44, hy, ORANGE, vertical=True)
    # كابل أمامي
    d.line([(hx + 22, hy), (40, 210)], fill=CABLE, width=3)


def draw_chest_machine(d, p, angle):
    """ماكينة تجميع صدر — جالس يدفع للمقدمة"""
    machine_seat_front(d)
    dy = {"incline": -16, "decline": 14}.get(angle, 0)
    sh, hip = 178 + dy, 262
    head(d, CX - 10, sh - 22)
    torso(d, CX - 10, sh, CX - 10, hip)
    d.line([(CX - 14, hip), (CX - 40, 302)], fill=GRAY, width=10)
    d.line([(CX + 4, hip), (CX - 16, 304)], fill=GRAY, width=10)
    # مقابض أمام الصدر تُدفع للأمام (بالعرض: تقترب من المنتصف)
    hx0, hx1 = CX - 92, CX + 76
    t = p
    lx = hx0 + t * 52
    rx = hx1 - t * 52
    hy = sh + 30
    arm(d, CX - 36, sh + 4, lx - 14, hy + 14, lx, hy, SKY)
    arm(d, CX + 16, sh + 4, rx + 14, hy + 14, rx, hy, GREEN)
    dumbbell(d, lx, hy, RED, vertical=True)
    dumbbell(d, rx, hy, ORANGE, vertical=True)
    d.line([(lx, hy - 30), (lx, hy)], fill=STEEL, width=5)
    d.line([(rx, hy - 30), (rx, hy)], fill=STEEL, width=5)


def draw_pec_deck(d, p, reverse=False):
    """ماكينة فراشة — جالس يجمع/يفتح الذراعين"""
    machine_seat_front(d)
    sh, hip = 178, 262
    head(d, CX - 10, sh - 22)
    torso(d, CX - 10, sh, CX - 10, hip)
    d.line([(CX - 14, hip), (CX - 40, 302)], fill=GRAY, width=10)
    d.line([(CX + 4, hip), (CX - 16, 304)], fill=GRAY, width=10)
    sp = 34 + p * 48
    hy = sh + 26
    arm(d, CX - 36, sh + 4, CX - 60, hy + 10, CX - 10 - sp, hy, SKY)
    arm(d, CX + 16, sh + 4, CX + 44, hy + 10, CX - 10 + sp, hy + 6, GREEN)
    # أذرع الماكينة
    d.line([(CX - 10 - sp, hy), (CX - 10 - sp, hy - 44)], fill=STEEL, width=5)
    d.line([(CX - 10 + sp, hy + 6), (CX - 10 + sp, hy - 38)], fill=STEEL, width=5)
    dumbbell(d, CX - 10 - sp, hy, RED, vertical=True)
    dumbbell(d, CX - 10 + sp, hy + 6, ORANGE, vertical=True)


def draw_leg_machine(d, p, kind):
    """ماكينة أرجل جانبية"""
    leg_machine_side(d, kind)
    # figure جالس جانبي
    hip = (415, 232)
    sh = (452, 178)
    head(d, 470, 158)
    d.line([sh, hip], fill=GREEN, width=22)
    if kind == "legpress":
        # الفخذ + الساق يدفعان المنصة
        knee = (330, 236 - p * 8)
        foot = (232, 244)
        d.line([hip, knee], fill=GRAY, width=10)
        d.line([knee, foot], fill=GRAY, width=10)
        d.ellipse([222, 234, 244, 254], fill=STEEL)
    elif kind == "legext":
        # الساق ترتفع من الأسفل للأعلى
        knee = (320, 236)
        foot = (300 - p * 74, 300 - p * 62)
        d.line([hip, knee], fill=GRAY, width=10)
        d.line([knee, foot], fill=GRAY, width=10)
        d.ellipse([foot[0] - 12, foot[1] - 10, foot[0] + 12, foot[1] + 10], fill=STEEL)
    else:  # legcurl — الساق تنثني للخلف
        knee = (320, 236)
        foot = (246 - p * 66, 250 + p * 54)
        d.line([hip, knee], fill=GRAY, width=10)
        d.line([knee, foot], fill=GRAY, width=10)
        d.ellipse([foot[0] - 12, foot[1] - 10, foot[0] + 12, foot[1] + 10], fill=STEEL)
    # ذراعان تمسكان المقعد
    arm(d, sh[0], sh[1], sh[0] - 24, sh[1] + 34, 390, 236, SKY)


def draw_calf_machine(d, p, seated=False):
    rise = p * 14
    if seated:
        # سمانة جالس: رصيف أوزان على الفخذ + كعبان يرتفعان
        machine_seat_front(d)
        sh, hip = 178, 262
        hy = sh - rise
        head(d, CX - 10, hy - 22)
        torso(d, CX - 10, hy, CX - 10, hip)
        d.line([(CX - 14, hip), (CX - 44, 306)], fill=GRAY, width=10)
        d.line([(CX + 4, hip), (CX - 16, 308)], fill=GRAY, width=10)
        # لوح الأوزان فوق الركبتين يرتفع
        d.rectangle([CX - 66, 276 - rise, CX + 46, 292 - rise], fill=STEEL)
        arm(d, CX - 36, hy + 4, CX - 54, hy + 40, CX - 58, 278 - rise, SKY)
        arm(d, CX + 16, hy + 4, CX + 34, hy + 40, CX + 34, 278 - rise, GREEN)
    else:
        # سمانة واقف: كتفان تحت لوح + كعبان يرتفعان
        sh, hip = 150 - rise, 210 - rise
        standing_figure(d, sh, hip, 300)
        d.line([(CX - 14, hip), (CX - 18, 252 - rise), (CX - 20, 300)], fill=GRAY, width=10)
        d.line([(CX + 14, hip), (CX + 18, 252 - rise), (CX + 20, 300)], fill=GRAY, width=10)
        # لوح الكتفين
        d.rectangle([CX - 78, sh - 16, CX - 30, sh + 2], fill=STEEL)
        d.rectangle([CX + 34, sh - 16, CX + 82, sh + 2], fill=STEEL)
        arm(d, CX - 26, sh + 4, CX - 52, sh + 14, CX - 70, sh - 6, SKY)
        arm(d, CX + 26, sh + 4, CX + 52, sh + 14, CX + 70, sh - 6, GREEN)


def draw_dips(d, p):
    """دبس على بارين متوازيين"""
    drop = p * 36
    sh, hip = 142 + drop, 202 + drop
    dip_rig(d)
    head(d, CX, sh - 22)
    torso(d, CX, sh, CX, hip)
    arm(d, CX - 26, sh + 4, CX - 58, sh + 30, CX - 95, 124, SKY)
    arm(d, CX + 26, sh + 4, CX + 58, sh + 30, CX + 95, 124, GREEN)
    d.line([(CX - 14, hip), (CX - 32, hip + 32)], fill=GRAY, width=10)
    d.line([(CX + 14, hip), (CX + 32, hip + 32)], fill=GRAY, width=10)


# ---------------------------------------------------------------- equipment overlay
def overlay_equipment(d, anim, p, rig, opt):
    """يُرسم فوق/تحت حسب النوع — يعيد مواقع اليدين للرسم فوقها"""
    if rig == "STAND_BB":
        hold = opt.get("hold", "low")
        if hold == "curl":
            # بار بين اليدين (الحركة مع curl مرسومة يدًا بيد)
            lc = p
            le_y = 184
            lh = (CX - 28, le_y - 8 - lc * 42)
            rh = (CX + 28, le_y - 8 - lc * 42)
            bar_between(d, lh[0] - 10, lh[1], rh[0] + 10, rh[1])
        elif hold == "low":
            # بار متدلي بين اليدين — يتحرك مع wrist/shrug
            rise = (p * 16) if anim == "shrug" else 0
            curl = (p * 25) if anim == "wrist" else 0
            y = 244 - rise - curl
            bar_between(d, CX - 62, y, CX + 62, y)
    elif rig == "STAND_EZ":
        lc = p
        le_y = 184
        lh = (CX - 28, le_y - 8 - lc * 42)
        rh = (CX + 28, le_y - 8 - lc * 42)
        # بار زاوي: خط مركبي مائل قليلًا
        d.line([(lh[0] - 12, lh[1] + 6), (CX - 16, lh[1] - 8), (CX + 16, rh[1] - 8), (rh[0] + 12, rh[1] + 6)],
               fill=(226, 232, 240), width=6)
        for x, y in ((lh[0] - 12, lh[1] + 6), (rh[0] + 12, rh[1] + 6)):
            d.ellipse([x - 12, y - 17, x + 12, y + 17], fill=STEEL)
    elif rig == "STAND_DB":
        # دمبلات في اليدين حسب الحركة
        if anim in ("curl", "curlalt"):
            lc = p if anim == "curlalt" else max(p, 0.5)
            rc = (1 - p) if anim == "curlalt" else max(1 - p, 0.5)
            if anim == "curl":
                lc = rc = p
            lh = (CX - 28, 176 - lc * 42)
            rh = (CX + 28, 176 - rc * 42)
            dumbbell(d, lh[0] + 6, lh[1], RED)
            dumbbell(d, rh[0] - 6, rh[1], ORANGE)
        elif anim in ("raise", "rearraise"):
            hy = 205 - p * 50
            hx = 35 + p * 45
            dumbbell(d, CX - hx, hy, RED)
            dumbbell(d, CX + hx, hy, ORANGE)
        elif anim in ("tricepspush", "tricepsover", "tricepskick"):
            ext = (1 - p) if anim == "tricepsover" else p
            if anim == "tricepskick":
                dumbbell(d, CX - (45 + ext * 45), 170, RED)
                dumbbell(d, CX + (45 + ext * 45), 170, ORANGE)
            elif anim == "tricepsover":
                dumbbell(d, CX - 30, 80 + ext * 55, RED)
                dumbbell(d, CX + 30, 80 + ext * 55, ORANGE)
            else:
                hy = 165 + (1 - ext) * 45
                dumbbell(d, CX - 42, hy, RED)
                dumbbell(d, CX + 42, hy, ORANGE)
        elif anim in ("press", "overhead"):
            hy = (75 if anim == "overhead" else 115) + (1 - p) * 45
            dumbbell(d, CX - 55, hy - 8, RED, vertical=True)
            dumbbell(d, CX + 55, hy - 8, ORANGE, vertical=True)
        elif anim in ("flyfront", "flylying"):
            sp = 35 + p * 45
            dumbbell(d, CX - sp, 162, RED, vertical=True)
            dumbbell(d, CX + sp, 162, ORANGE, vertical=True)
        elif anim in ("row", "pullover"):
            hx = 105 - p * 55
            dumbbell(d, CX - hx, 185, RED)
            dumbbell(d, CX + hx, 185, ORANGE)
        elif anim == "wrist":
            curl = p * 25
            dumbbell(d, CX - 48, 193 - curl, RED)
            dumbbell(d, CX + 48, 193 - curl, ORANGE)
        elif anim == "shrug":
            rise = p * 16
            dumbbell(d, CX - 34, 232 - rise, RED)
            dumbbell(d, CX + 34, 232 - rise, ORANGE)
        elif anim in ("squat", "legpress", "legext", "legcurl"):
            pass  # ضمة الدمبل تُرسم داخل الحركة
        elif anim == "pulldown":
            hy = 85 + p * 55
            dumbbell(d, CX - 75, hy, RED)
            dumbbell(d, CX + 75, hy, ORANGE)
        elif anim == "calf":
            rise = p * 14
            dumbbell(d, CX - 34, 224 - rise, RED)
            dumbbell(d, CX + 34, 224 - rise, ORANGE)
    elif rig == "CABLE":
        level = opt.get("level", "high")
        cable_frame(d, level)
        # مواقع اليدين حسب الحركة
        pts = []
        if anim == "pulldown":
            hy = 85 + p * 55
            pts = [(CX - 75, hy), (CX + 75, hy)]
            d.line([(CX - 60, hy), (CX + 60, hy)], fill=(226, 232, 240), width=5)
        elif anim == "tricepspush":
            hy = 165 + (1 - p) * 45 if level == "high" else 165 + (1 - p) * 45
            pts = [(CX - 42, hy), (CX + 42, hy)]
            d.line([(CX - 42, hy), (CX + 42, hy)], fill=(226, 232, 240), width=5)
        elif anim == "tricepskick":
            hx = 45 + p * 45
            pts = [(CX - hx, 170), (CX + hx, 170)]
        elif anim == "tricepsover":
            hy = 80 + (1 - p) * 55
            pts = [(CX - 30, hy), (CX + 30, hy)]
        elif anim == "row":
            hx = 105 - p * 55
            pts = [(CX - hx, 185), (CX + hx, 185)]
            d.line([(CX - hx, 185), (CX + hx, 185)], fill=(226, 232, 240), width=5)
        elif anim == "rearraise":
            hy = 205 - p * 50
            hx = 35 + p * 45
            pts = [(CX - hx, hy), (CX + hx, hy)]
        else:
            pts = [(CX - 55, 170), (CX + 55, 170)]
        for hx, hy in pts:
            cable_line(d, hx, hy, level)


def render_frame(name, p):
    anim, rig, opt = SPECS[name]
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)

    # خلفية الجهاز أولًا
    if rig == "PULLUP":
        pass  # يُرسم داخل الحركة
    elif rig == "DIP":
        pass
    elif rig == "LAT":
        machine_seat_front(d)
    elif rig == "ROWM":
        machine_seat_front(d)
    elif rig == "CHEST":
        machine_seat_front(d)
    elif rig == "PEC":
        machine_seat_front(d)
    elif rig in ("LEGPRESS", "LEGEXT", "LEGCURL"):
        leg_machine_side(d, rig.lower())
    elif rig == "CALF_SEAT":
        pass
    elif rig == "CALF_STAND":
        pass
    elif rig in ("LIE_BB", "LIE_DB"):
        pass
    elif rig == "CABLE":
        cable_frame(d, opt.get("level", "high"))
    elif rig == "PULLUP":
        pullup_rig(d)
    elif rig == "DIP":
        dip_rig(d)

    # الجسم
    if rig in ("LIE_BB", "LIE_DB"):
        kind = {"press": "press", "flylying": "fly", "pullover": "pullover",
                "tricepsover": "skull"}.get(anim, "press")
        draw_lie_anim(d, p, kind, opt.get("angle", "flat"),
                      "bar" if rig == "LIE_BB" else "db")
        return img
    if rig == "LAT":
        draw_seated_lat(d, p, opt.get("grip", "wide"))
        return img
    if rig == "ROWM":
        draw_seated_row(d, p)
        return img
    if rig == "CHEST":
        draw_chest_machine(d, p, opt.get("angle", "flat"))
        return img
    if rig == "PEC":
        draw_pec_deck(d, p)
        return img
    if rig in ("LEGPRESS", "LEGEXT", "LEGCURL"):
        draw_leg_machine(d, p, rig.lower())
        return img
    if rig == "CALF_SEAT":
        draw_calf_machine(d, p, seated=True)
        return img
    if rig == "CALF_STAND":
        draw_calf_machine(d, p, seated=False)
        return img
    if rig == "DIP":
        draw_dips(d, p)
        return img

    # واقف (مع أو بدون تراكب الجهاز)
    if rig == "PULLUP":
        draw_stand_anim(d, "pullup", p, rig, opt)
        return img

    draw_stand_anim(d, anim, p, rig, opt)
    overlay_equipment(d, anim, p, rig, opt)

    # كيبل: خطوط بعد اليدين
    if rig == "CABLE":
        pass  # تمت داخل overlay

    return img


def parse_anims_from_html():
    html = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "index.html"),
                encoding="utf-8").read()
    block = re.search(r"const EXERCISE_GUIDES = \{(.*?)\n    \};", html, re.S)
    return dict(re.findall(r'"([^"]+)": \{ anim: "([a-z]+)"', block.group(1)))


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    html_anims = parse_anims_from_html()

    # تحقق: كل تمرين في الصفحة له spec
    missing = [n for n in html_anims if n not in SPECS]
    if missing:
        print("SPECS ناقصة لـ:", missing)

    media_video = {}
    names = list(SPECS.keys())
    for i, name in enumerate(names, 1):
        frames = []
        for f in range(N_FRAMES):
            t = f / N_FRAMES
            p = (1 - math.cos(2 * math.pi * t)) / 2
            frames.append(np_array(render_frame(name, p)))
        out = os.path.join(OUT_DIR, f"{i:02d}.mp4")
        iio.imwrite(out, np_stack(frames), fps=FPS, codec="libx264", quality=7)
        media_video[name] = f"videos/exercises/{i:02d}.mp4"
        print(f"{i:02d} {name} -> {os.path.getsize(out)//1024}KB")

    # تحديث exercise-media.js بإضافة حقل video
    import json
    root = os.path.dirname(os.path.abspath(__file__))
    src = open(os.path.join(root, "exercise-media.js"), encoding="utf-8").read()
    data = json.loads(src[src.index("=") + 1: src.rindex(";")].strip())
    for n, v in media_video.items():
        if n in data:
            data[n]["video"] = v
    with open(os.path.join(root, "exercise-media.js"), "w", encoding="utf-8") as f:
        f.write("/* صور ومقاطع شرح التمارين — مصدر الصور: free-exercise-db (Unlicense) */\n")
        f.write("const EXERCISE_MEDIA = " + json.dumps(data, ensure_ascii=False, indent=1) + ";\n")
    print("exercise-media.js updated with video fields")


def np_array(img):
    import numpy as np
    return np.asarray(img)


def np_stack(frames):
    import numpy as np
    return np.stack(frames)


if __name__ == "__main__":
    main()
