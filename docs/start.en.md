[Русский](start.md) · [Meluet](../README.en.md)

# Working with Meluet

Extract the archive into a writable directory. Use Python 3.11 or later. On Windows double-click **Start.cmd**. From the project directory you can also run

```sh
python -B -X utf8 server.py --open
```

Open http://127.0.0.1:18776/ on this computer and leave the terminal running. To make a backup, stop the server with Ctrl+C and copy the entire `data/` directory.

## Your first board

The editor opens in English on a fresh install. Click the board title and use **Language** to switch languages. Save your edits first. The page reloads and your board content stays in its original language. Double-click any of the eight sticky notes to edit it. Press Ctrl+Enter to save or Escape to cancel. Use Ctrl+Z to undo a saved change. Drag a note to move it.

Click the board title in the top left. **Your boards** lists your boards. Click **New board**, enter a title, then choose **Create blank board** to create a blank board. **Restore sample** replaces the current board after confirmation. Use the demo below for a separate English copy.

## Controls

- **V** selects objects. **H** lets you pan the canvas.
- Press **N** and click on the canvas to add a sticky note.
- **T** inserts text. Press **L** and pick two objects to connect them.
- **0** fits the board. Click the zoom percentage to reset to 100%.
- **Templates** in the bottom left opens templates. On narrow screens, use the three-dot menu for more tools.

In a narrow window, use the arrows to switch between branches of a mind map. Tap a row to zoom in on a note. This only changes your own view. **Read map** takes you back to the reader.

## Try an MCP edit

In another terminal, with the server running, run the command below and open the URL it prints. The script creates a separate board, checks its contents and pauses. Drag the trailer note, then return to the second terminal and press Enter to reschedule the pilot.

```sh
python -B -X utf8 examples/podcast.py --url http://127.0.0.1:18776 --interactive
```

The example works without an AI service. To add your own assistant, [configure MCP](mcp.md). A local link only works on the machine running Meluet. Opening the same URL on a phone points to the phone itself.
