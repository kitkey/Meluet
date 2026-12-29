[Русский](README.md) · [Controls](docs/start.en.md) · [Connect an assistant](docs/mcp.md)

# Meluet

**A local whiteboard you and your AI assistant can edit together.** Drag a sticky note. Let your assistant change the date on the next one over MCP. Both edits stick.

![On a podcast map, the trailer note moves to the right. An MCP script changes Thursday to Friday on the other note.](docs/board.en.gif)

[See the whole board](docs/desktop.en.png) · [Read the demo code](examples/podcast.py)

The board has 41 objects. A script plays the assistant in this demo. After rescheduling the pilot, it checks that the other 40 objects are exactly as you left them.

## Run locally

All you need is Python 3.11 or later and a browser. Meluet runs offline, with no account or package installs. The editor and sample board open in English. To change the interface language, click the board title and choose **Language**. This only changes your view. Your notes stay as you wrote them.

On Windows, double-click **Start.cmd**. Or run this from the project directory instead.

```sh
python -B -X utf8 server.py --open
```

The [sample board](http://127.0.0.1:18776/) opens in your browser. Double-click a note, type something and press **Ctrl+Enter**. Press **0** to fit the whole board on screen.

### You can drag the notes in this PNG

[Open the podcast PNG](examples/podcast.en.png) and use **Download raw file** to save the original. Click the board title, choose **New board**, give it a name and click **Create blank board**. Choose **Import from file** and select the PNG. Confirm replacing the blank board.

Now drag a note. The PNG embeds the whole board, right down to the individual bars in the waveform. Send the original as a file when sharing it. Image compression tools may strip the board data.

## Try the demo without an API key

Leave the server running. In a second terminal, run this from the same directory.

```sh
python -B -X utf8 examples/podcast.py --url http://127.0.0.1:18776 --interactive
```

1. Open the link printed in the second terminal. Each run creates a separate board.
2. Drag the trailer note in the **Launch** branch.
3. Return to the second terminal and press **Enter**. Thursday changes to Friday on the other note.

Try it again and edit the date yourself before the last step. The script detects your edit and stops.

## Bring your own assistant

Click **MCP** on the board and enter the absolute path to the project directory. Copy the settings into a client that supports the Model Context Protocol (MCP). [Configuration and access](docs/mcp.md).

Try this on the English podcast board.

> Find the Recording branch. Add a sticky note that says “Get the guest’s permission to record” and connect it to that branch. Show me a preview and wait for my approval before saving.

Your assistant can inspect notes and connections, preview changes and submit them against the board revision it read. If you edit the board in the meantime, the server rejects the stale write.

## More ways to use the board

- **Plan a release.** Give your assistant a list of tasks, dates and dependencies. It can build a roadmap and return IDs for individual tasks so you can edit them later.
- **Trace a request.** Map the calls between a browser, a server and a database. Edit the labels and connections on the canvas.
- **Explore a metric.** Plot activity by hour and weekday as a heatmap. Add a line chart next to it to compare two periods.

In a narrow window, [read the map one branch at a time](docs/mobile.en.png). Tap a row to [zoom to its note](docs/focus.en.png).

## Where your data goes

By default, the server listens only on `127.0.0.1:18776` on this computer. To make a backup, stop it with **Ctrl+C** and copy the `data/` directory. Keep that directory private.

A connected client may be able to read other boards on the server and send content to its model provider. For an isolated demo, start a separate instance with a different data directory and a free port. [More on access](docs/mcp.md).

## Run the tests

```sh
python -B -X utf8 -m unittest discover -s tests
```

The [demo tests](tests/test_podcast.py) cover both languages and persistence across restarts. [Tabler icon license](web/Tabler.LICENSE.txt).
