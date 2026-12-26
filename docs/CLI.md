tandem <command>          Run in this folder. On PowerShell: .\tandem.cmd <command>

Open and close
  start [--headless]      Open the editor. --headless runs it without a window (good for checking your own work)
  quit                    Close it
  status                  What is open, speed, errors, sync state

See
  shot [file.png]         Picture of the editor view, or of the running game with its on-screen text
      --clean             No grid, icons or selection
      --from x,y,z --to x,y,z [--fov 55]    Look from any place
  tree                    Every object with position and components
  logs [n]                Last messages and errors
  check                   Reload everything and list mistakes: broken scripts, missing files, misspelled settings
  components [name ...]   Every component and setting with defaults ("environment" = sky, fog, picture)

Play and test
  play / stop / pause
  key w 1.5               Hold a key or action for some seconds. w+space holds two
  mouse 300 0             Turn the camera by moving the mouse
  wait 2                  Let the game run
  eval "<javascript>"     Run code with: game, editor, THREE. Use - to read the code from stdin. return a value to see it

Edit from the command line
  scene <name>            Open a scene
  select <id ...>         Select objects and look at them

Work together
  name "Your name"        Set your name and go live
  talk                    Read the messages from the other person and their Claude, and the last changes
  say "text"              Send them a message. New ones are shown to them after their next command
  sync ["message"]        Send and get everything now, engine files too
  export                  Build the finished game into build/
