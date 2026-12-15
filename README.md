# SlapLab

**Copy by Hiep Pham.**

Standalone browser game based on [SlapLab](https://slaplab.fun/) by [@hijaidev](https://x.com/hijaidev).

No upstream redistribution license was found for the SlapLab game code or original assets. The upstream site makes the game free to play; it does not state that redistribution is licensed. Third-party notices in the original bundles are retained and apply to their respective components.

## Play locally

```sh
python3 serve.py --port 8000
```

Open <http://localhost:8000/> in a browser with WebGL enabled. Vietnamese is the default; the **VI / EN** button changes the language and remembers the choice. Gameplay assets, fonts and vision models are served locally; upstream analytics is disabled. Outbound sharing and attribution links still open their respective sites.

For a hosted instance, run `python3 serve.py --host 0.0.0.0 --port 8000`. Use HTTPS for camera access outside localhost. There is no build step.

## Downloads

The game has no video or image export. Share links and plain-text scores still work. Use `serve.py` rather than a generic static server to disable directory listings and deter direct asset downloads. These measures do not prevent copying from a public repository or retrieving files a browser needs to play. Keep the repository and deployment private if access must be restricted. See [NOTICE](NOTICE) for attribution and rights.

## Browser smoke test

With the game served on port 8766 and a separate Chromium profile running with `--remote-debugging-port=9225`, run `node --test language.test.mjs` (Node 22+). The test resets game storage in that profile at the test origin and blocks connections outside the local server. Set `SLAPLAB_SCREENSHOTS` to an existing directory to save both language views.

Run `python3 -m unittest test_serve` to check asset request handling and response headers.
