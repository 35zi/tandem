# Tandem

En 3D-spillmotor med editor, laget så to personer kan bygge samme spill samtidig, med hver sin Claude.

![Startspillet i Tandem](docs/game.png)

## Kom i gang (Windows 10 og 11)

1. Installer [Git](https://git-scm.com/download/win) hvis du ikke har det.
2. Åpne PowerShell der du vil ha prosjektet, og skriv:

   ```powershell
   git clone https://github.com/35zi/tandem
   ```
3. Dobbeltklikk **Start.cmd** i mappen `tandem`. Den bygger et lite startprogram første gang, og åpner editoren.
4. Trykk **Play**. WASD for å løpe, Space for å hoppe (to ganger), Shift for dash.

Du kan også åpne Claude Code og skrive: *"Klon https://github.com/35zi/tandem og start den."*

## Jobbe sammen

1. Eieren inviterer vennen: [Settings, Collaborators](https://github.com/35zi/tandem/settings/access), **Add people**. Vennen trenger en GitHub-konto og må godta invitasjonen.
2. Begge trykker **Work together** øverst til høyre, skriver navnet sitt og trykker **Go live**. Første gang åpner GitHub en innlogging.
3. Ferdig. Det dere lagrer i `game`-mappen dukker opp hos den andre etter noen sekunder. Fanen **Activity** viser hvem som gjorde hva.

Dere kan endre samme scene samtidig, den flettes objekt for objekt. Endrer dere samme linje i samme script, sier Tandem fra, og ingenting går tapt.

## Bruke Claude

Åpne mappen `tandem` i Claude Code. Claude leser `CLAUDE.md` og kan da bygge baner, skrive scripts, starte spillet, trykke på taster og se på bilder av resultatet. Prøv for eksempel *"lag en ny bane med lava og bevegelige plattformer"*.

## Hva den kan

- **Grafikk:** PBR-materialer, myke skygger, himmel med skyer, bloom, ambient occlusion, tåke, partikler, gress med vind, terreng og vann
- **Fysikk:** faste, fallende og bevegelige objekter, triggere, og en figur som går i bakker og trapper
- **Scripts** i JavaScript som oppdateres mens spillet kjører, lyd i 3D, innebygde lydeffekter, UI, gamepad og lagring
- **Editor:** flytte, rotere og skalere, angre, prefabs, inspector, konsoll, dra inn `.glb`, bilder og lyd
- **Export:** ferdig spill som `.exe` for Windows og som nettside

| Editor | |
|---|---|
| Høyre musetast + WASD | Fly rundt |
| Hjul / midterste knapp | Zoom / flytt |
| W E R, F | Flytt, roter, skaler, se på valgt objekt |
| Ctrl+Z, Ctrl+D, Delete | Angre, dupliser, slett |
| F5, F6 | Play/stopp, pause |

## Bygget på

[three.js](https://threejs.org) (MIT) tegner grafikken og [Rapier](https://rapier.rs) (Apache 2.0) regner fysikken. Lisensene ligger i `engine/lib`.
