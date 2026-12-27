# 環境之一：白色弧形工作台的辦公室，踢踢在好幾台裝置間打字。用法見 place.py。
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import model as m
from mathutils import Vector
from place import Place

import render as r


class Office(Place):
    NAME, YAW = "office", r.YAW

    def build(self):
        self.floor, self.screens = m.ground(), {}
        white, dark = m.paint("#f4f1ee", rough=0.45, coat=0.15), m.paint("#3a3d45", rough=0.45, coat=0.2)
        self.counter(white, m.paint("#e6e0dc", rough=0.6))
        self.keyboard(0, dark)
        self.laptop("left", -self.SIDE, m.steel(), 5)
        self.laptop("right", self.SIDE, m.paint("#ff8a63", rough=0.42, coat=0.2), 2)
        self.slate("tablet", -34, dark, 0.27, 0.2)
        self.slate("phone", 33, dark, 0.13, 0.22)
        self.monitor("wide_left", -133)
        self.monitor("wide_right", 133)
        self.rack((-3.06, 0.7))
        self.plant((3.12, 0.8))
        cup = m.IcedAmericano()
        cup.fill(0.7)
        cup.cup.parent, cup.cup.location, cup.cup.scale = self.root, (*self.spot(103, 1.3), self.TOP), (0.18,) * 3
        book = m.pivot(self.root, (*self.spot(-103, 1.3), self.TOP), "筆記本")
        book.rotation_euler = (0, 0, math.radians(-14))
        m.slab((0.17, 0.23, 0.024), m.paint("#ff6a3d", rough=0.7), book, (0, 0, 0.024), 0.01)
        m.slab((0.16, 0.22, 0.02), white, book, (0.005, 0.005, 0.068), 0.008)

    def monitor(self, name, angle, far=2.75, high=1.27, wide=1.06, tall=0.57, mat=None):
        """落地架撐著的大螢幕，正對著他；螢幕上的內容由 hooks/ 即時畫在上面。"""
        mat = mat or m.paint("#3a3d45", rough=0.45, coat=0.2)
        base = self.seat(angle, far, 0, name)
        m.disc(0.4, 0.05, m.steel(), base, (0, 0.12, 0.025), "Z", 0.4)
        m.tube([(0, 0.12, 0.04), (0, 0.12, high * 0.5), (0, 0.12, high)], 0.05, m.steel(), base)
        m.slab((0.16, 0.05, 0.1), m.paint("#2b2e35", rough=0.4, metal=0.5), base, (0, 0.07, high), 0.02)
        head = m.pivot(base, (0, 0, high))
        head.rotation_euler = (-0.06, 0, 0)
        m.slab((wide, 0.04, tall), mat, head, (0, 0, 0), 0.035)
        self.keep(name, m.slab((wide - 0.05, 0.006, tall - 0.05), m.paint("#0b0d12", rough=0.35, coat=0.25), head, (0, -0.038, 0), 0.005), wide - 0.05, tall - 0.05, -0.007)

    def keep(self, name, one, x, z, y):
        """記下螢幕的四個角（左上、右上、左下、右下，從他那一側看）。"""
        bpy.context.view_layer.update()
        self.screens[name] = [one.matrix_world @ Vector(v) for v in ((-x, y, z), (x, y, z), (-x, y, -z), (x, y, -z))]

    def places(self):
        return {**{name: [self.flat(p) for p in spots] for name, spots in self.screens.items()}, "cover": self.outline(self.box)}

    def outline(self, corners):
        """主機櫃在畫面上的輪廓：它站在左邊螢幕前面，螢幕的內容畫到這裡要裁掉。"""
        spots = sorted({tuple(round(n, 2) for n in self.flat(p)) for p in corners})
        cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
        sides = []
        for path in (spots, spots[::-1]):
            side = []
            for p in path:
                while len(side) > 1 and cross(side[-2], side[-1], p) <= 0:
                    side.pop()
                side.append(p)
            sides += side[:-1]
        return [list(p) for p in sides]

    def busy(self, f):
        r.frantic(self.bot, f, self.slide)

    def slate(self, name, angle, mat, wide, tall):
        """平板和手機：斜躺在小腳架上，朝著他的臉。"""
        base = self.seat(angle, self.REACH + 0.14, self.TOP, name)
        m.slab((wide * 0.6, 0.02, 0.05), m.steel(), base, (0, tall * 0.72, 0.05), 0.015)
        body = m.pivot(base, (0, -tall * 0.8, 0.02))
        body.rotation_euler = (math.radians(-79), 0, 0)
        m.slab((wide, 0.018, tall), mat, body, (0, 0, tall), 0.016)
        self.keep(name, m.slab((wide - 0.02, 0.004, tall - 0.02), m.paint("#0b0d12", rough=0.35, coat=0.25), body, (0, -0.017, tall), 0.0035), wide - 0.02, tall - 0.02, -0.005)

    def rack(self, at):
        """主機櫃：一直在閃燈；燈貼在櫃子上，不挖空。"""
        base = m.pivot(self.root, (*at, 0), "主機櫃")
        base.rotation_euler = (0, 0, math.radians(24))
        m.slab((0.42, 0.36, 0.86), m.paint("#2f323a", rough=0.45, coat=0.2), base, (0, 0, 0.9), 0.05)
        bpy.context.view_layer.update()
        self.box = [base.matrix_world @ Vector((x * 0.42, y * 0.36, 0.9 + z * 0.86)) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
        for i in range(6):
            m.slab((0.35, 0.012, 0.1), m.paint("#1b1d23", rough=0.4), base, (0, -0.362, 1.55 - i * 0.24), 0.01)
        self.keep("rack", m.slab((0.34, 0.002, 0.72), m.paint("#1b1d23", rough=0.4, alpha=0), base, (0, -0.375, 0.95), 0.001), 0.33, 0.7, 0)

    def plant(self, at):
        base = m.pivot(self.root, (*at, 0), "植物")
        m.blob((0.3, 0.3, 0.3), m.paint("#f4f1ee", rough=0.6), base, (0, 0, 0.3), p=2.8)
        m.disc(0.25, 0.04, m.paint("#4a3a33", rough=0.9), base, (0, 0, 0.58), "Z", 0.3)
        leaf = m.paint("#7fa58c", rough=0.6, coat=0.15)
        for i in range(9):
            turn, lean, tall = i * 2.4, 0.22 + 0.07 * (i % 4), 0.62 + 0.13 * (i % 3)
            one = m.pivot(base, (0.05 * math.cos(turn), 0.05 * math.sin(turn), 0.55))
            one.rotation_euler = (lean, 0, turn)
            m.blob((0.15, 0.025, tall / 2), leaf, one, (0, 0, tall / 2), p=2, n=32)


if __name__ == "__main__":
    Office.main()
