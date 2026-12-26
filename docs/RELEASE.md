# Give a finished game to people without Claude or Git

The page https://github.com/35zi/tandem/releases/tag/spill holds one zip per game. Links never change:
`https://github.com/35zi/tandem/releases/download/spill/<Name>.zip`

1. `./tandem.cmd check`, then `./tandem.cmd export` (builds the game named in `game/project.json`).
2. In PowerShell: `Compress-Archive build/windows/SlopeZ build/SlopeZ.zip -Force`
3. `gh release upload spill build/SlopeZ.zip --clobber` (replaces the old version, or adds a new game).
4. New game: add its link to the release text with `gh release edit spill --notes-file ...` and to `README.md`.
5. Download the zip from the link, unpack it in an empty folder and start it, to know that it works.

It is public, so only do this when the owner has asked for the game to be shared.
