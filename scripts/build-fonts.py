# -*- coding: utf-8 -*-
"""
生成自托管的中文子集字体（woff2）：
  public/assets/fonts/NotoSerifSC-sub.woff2  ←  NotoSerifSC-VF.ttf
  public/assets/fonts/NotoSansSC-sub.woff2   ←  NotoSansSC-VF.ttf

字符集 = 站内所有界面文案用字 + ASCII 可见字符 + 常用标点 + GB2312 一级汉字（3755 字）。
这样界面文案 100% 命中子集字体，用户自己写的信也几乎不会缺字；缺字时按 CSS 字体栈回退到系统字体。

用法（需要 fonttools 与 brotli）：
  python scripts/build-fonts.py
  # 可选：--src-dir 指定系统字体目录，默认 C:/Windows/Fonts
"""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "assets" / "fonts"
SCAN_EXT = {".html", ".js", ".css", ".md", ".json", ".svg"}


def gb2312_level1() -> set[str]:
    """GB2312 一级汉字（16~55 区，3755 字）。"""
    chars: set[str] = set()
    for hi in range(0xB0, 0xD8):
        for lo in range(0xA1, 0xFF):
            if hi == 0xD7 and lo > 0xF9:
                break
            try:
                chars.add(bytes([hi, lo]).decode("gb2312"))
            except UnicodeDecodeError:
                pass
    return chars


def collect_chars() -> set[str]:
    chars: set[str] = set()
    for base in (ROOT / "public", ROOT / "server", ROOT / "tests"):
        if not base.exists():
            continue
        for path in base.rglob("*"):
            if not path.is_file() or path.suffix.lower() not in SCAN_EXT:
                continue
            if "vendor" in path.parts:
                continue
            try:
                text = path.read_text(encoding="utf-8")
            except (UnicodeDecodeError, OSError):
                continue
            chars.update(text)
    for p in ROOT.glob("*.md"):
        try:
            chars.update(p.read_text(encoding="utf-8"))
        except (UnicodeDecodeError, OSError):
            pass
    # ASCII 可见字符 + 常用标点
    chars.update(chr(c) for c in range(0x20, 0x7F))
    chars.update("　！？。，、；：·…—–“”‘’（）【】《》〈〉「」『』〔〕￥×÷°←→↑↓↗√✓✔✕✖•‰％℃№")
    chars = {c for c in chars if c.isprintable() or c == " "}
    # 去掉控制字符与不可见字符
    chars = {c for c in chars if not (0xD800 <= ord(c) <= 0xDFFF)}
    chars = {c for c in chars if ord(c) >= 0x20}
    chars.update(gb2312_level1())
    return chars


def build(src: Path, dst: Path, chars: set[str]) -> None:
    from fontTools import subset
    from fontTools.ttLib import TTFont

    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    options.notdef_outline = True
    options.recalc_bounds = True
    options.recalc_timestamp = False
    options.drop_tables += ["DSIG"]
    options.unicodes = sorted({ord(c) for c in chars})
    # 保留变量字体轴（默认 Noto VF 含 wght 轴）
    font = TTFont(str(src), lazy=False)
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=options.unicodes)
    subsetter.subset(font)
    dst.parent.mkdir(parents=True, exist_ok=True)
    font.save(str(dst))
    font.close()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src-dir", default="C:/Windows/Fonts")
    args = ap.parse_args()
    src_dir = Path(args.src_dir)
    serif = src_dir / "NotoSerifSC-VF.ttf"
    sans = src_dir / "NotoSansSC-VF.ttf"
    missing = [str(p) for p in (serif, sans) if not p.exists()]
    if missing:
        print("找不到源字体：\n  " + "\n  ".join(missing))
        print("请安装 Noto Serif SC / Noto Sans SC，或用 --src-dir 指定字体目录。")
        return 1
    chars = collect_chars()
    print(f"字符集：{len(chars)} 个字符")
    for label, src, dst in (
        ("Serif", serif, OUT_DIR / "NotoSerifSC-sub.woff2"),
        ("Sans", sans, OUT_DIR / "NotoSansSC-sub.woff2"),
    ):
        build(src, dst, chars)
        print(f"{label}: {dst.relative_to(ROOT)}  {dst.stat().st_size / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
