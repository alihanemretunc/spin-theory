# Rally data

`rallies.json` holds 8 rallies from men's singles matches of WTT Champions 2022-2023, and `../../beat/data/` holds six levels built from the shots of such matches, both converted from **TT4D: A Pipeline and Dataset for Table Tennis 4D Reconstruction From Monocular Videos** (ACM Multimedia 2026), https://nimsi123.github.io/tt4d/ and https://github.com/Nimsi123/tt4d.

Changes made: players lifted onto the floor and smoothed, every shot fitted again with this game's ball physics, stored in a compact format (`tools/pov`). For the levels, strokes were averaged with similar strokes of the data set, shots of a match were linked into one rally with calculated shots, and their timing was rounded to a beat (`tools/beat`). Player names were read from the broadcasts and are given as facts; the characters are not portraits.

The TT4D repository is licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/); a separate licence for the dataset is not stated. This file is therefore shared under the same terms: credit the authors, **non-commercial use only**, share alike. It is not covered by any other terms of this repository. No video is included. If you are one of the authors and want it changed or removed, please open an issue.
