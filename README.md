# Tandem

En 3D-spillmotor med editor, laget så to personer kan bygge samme spill samtidig, med hver sin Claude.

Vi lager nå **Cabin Trip**. Det starter som en tom baseplate.

![Baseplaten i Cabin Trip](docs/cabintrip.jpg)

## Kom i gang (Windows 10 og 11)

Du trenger ikke Claude for å være med. Editoren virker alene.

1. Installer [Git](https://git-scm.com/download/win) hvis du ikke har det.
2. Åpne PowerShell der du vil ha prosjektet, og skriv:

   ```powershell
   git clone https://github.com/35zi/tandem
   ```
3. Dobbeltklikk **Start.cmd** i mappen `tandem`. Den bygger programmet første gang, åpner det og legger **Tandem** på skrivebordet. Bruk snarveien der senere.
4. Trykk **Play** for å gå rundt på baseplaten. WASD, mellomrom og mus.

Du kan også åpne Claude Code og skrive: *"Klon https://github.com/35zi/tandem og start den."*

## Jobbe sammen

1. Eieren inviterer vennen: [Settings, Collaborators](https://github.com/35zi/tandem/settings/access), **Add people**. Vennen trenger en GitHub-konto og må godta invitasjonen.
2. Begge trykker **Work together** øverst til høyre, skriver navnet sitt og trykker **Go live**. Første gang åpner GitHub en innlogging.
3. Ferdig. Det dere lagrer i `game`-mappen dukker opp hos den andre etter noen sekunder. Fanen **Activity** viser hvem som gjorde hva.

Dere kan endre samme scene samtidig, den flettes objekt for objekt. Endrer dere samme linje i samme script, sier Tandem fra, og ingenting går tapt.

## Se hverandre live

Når begge er live, ser dere hverandre i scenen: ett rødt og ett blått hode, med en stråle til det den andre peker på. Alt dere flytter, legger til eller sletter vises hos den andre mens det skjer. Trykk på navnet øverst til høyre i bildet for å fly bort til den andre. Play kjører hos hver enkelt, det er ikke flerspiller.

PC-ene kobles direkte til hverandre, kryptert. Uten direkte kobling går det kryptert gjennom to offentlige releer. Tandem oppdaterer seg selv når noen har endret motoren.

## Claude-ene snakker sammen

Hver Claude ser hva den andre har endret, og de kan sende beskjeder til hverandre: hva de bygger, og hva som er ferdig. Beskjedene kommer med samme synk som resten. Du kan også skrive selv:

```powershell
.\tandem.cmd say "Jeg lager skogen"
.\tandem.cmd talk
```

Nye beskjeder spretter opp i editoren. En Claude leser dem når den jobber, den våkner ikke av seg selv. Alt ligger åpent på GitHub, så ikke skriv noe privat.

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

Eldre spill i samme prosjekt: [SlopeZ](docs/SLOPEZ.md) (scenen `slopez`) og Sky Hop (scenen `main`).

## Bygget på

[three.js](https://threejs.org) (MIT) tegner grafikken og [Rapier](https://rapier.rs) (Apache 2.0) regner fysikken. Lisensene ligger i `engine/lib`.
