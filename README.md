# Shooting Star Moments

Share a happy moment in a live sky. Choose **Add your star** to open the writing window. Enter an optional name or choose **Share anonymously**; use **Add an emoji** if you like, and optionally attach a JPG, PNG, or WebP image up to 2 MB. Send a star, then click **View your star** to open it. Anyone—including the sender—can like it, add a reaction, and leave a comment. Reaction counts also appear on the moving stars. Click outside the star window to close it. The sky connects real moments into small shared constellations, and newly added stars glow into place. Groups try to mix displayed names; without login, names are not verified and anonymous posts cannot be reliably identified as belonging to the same person. Stars grow with likes; the most-loved stars have a special glow. **Save star card** downloads an image, and the sound button remembers your preference. Soft button sounds play when you click; a chime plays after you send a star. Nothing plays on page load, and the sound setting controls both. Choose one reaction per browser, choose another to change it, or tap it again to remove it.

## Run it

1. Install Python 3 if needed.
2. Open a terminal in this folder and run:
   ```bash
   python3 server.py
   ```
   On Windows, try `python server.py` if `python3` doesn't work.
3. Open http://localhost:8000 in your browser. To see live updates, open the same address in another tab. For a separate visitor identity, use a different browser or a private window.
4. Stop the server with Ctrl+C. Moments are saved in `sky.sqlite3` in this folder, so they remain after a restart. To reset, stop the server and delete `sky.sqlite3`; the sample stars return when you restart.

The website uses plain HTML, CSS, and vanilla JavaScript. `server.py` is a small Python standard-library server: it shares data with everyone connected to that server using SQLite and Server-Sent Events. There are no packages or build tools. Constellations occupy separate, evenly spaced areas, and the sky grows taller as more moments arrive. The sky currently shows all saved moments; as it grows, consider adding pagination or a limit.

## Important notes

- This version skips Google and Firebase and needs the Python server running. It cannot be deployed by uploading the folder to Netlify's static hosting; a hosted Python server is needed for a public link. The earlier Firebase version is separate.
- Likes and reactions use an anonymous ID saved in browser storage. They are limited per browser, not per verified person: clearing storage, using another browser, or editing requests bypasses this. Names are not verified.
- Images are visible to everyone with access to the server, and original image metadata is retained. Avoid uploading sensitive photos. Images are stored in the same SQLite file as moments.
- This server has no moderation, rate limiting, or production-grade abuse protection. Do not use it for sensitive data or an unrestricted public launch.

## Open the shared sky on a phone

1. On the computer, select **Open on phone** in the top bar.
2. Scan the QR code with your phone camera. The phone opens the same sky with the writing window ready. A sent star appears for everyone connected to that running server.
3. If the displayed link starts with `localhost` or `127.0.0.1`, it will not work on a different device. Either open the site at a publicly reachable HTTPS link and generate the QR there, or use your computer's local network address and port, such as `http://192.168.1.10:8000`. Enter that address in the QR window and select **Update QR**. Use your actual computer's address, not the example.
4. For a local network address, connect both devices to the same network, keep `python3 server.py` running, and allow incoming connections to port 8000 through your firewall if needed. Plain HTTP is not encrypted; use HTTPS for public sharing. If a preview or hosted site requires access permissions, your phone needs those too.  

The QR code is generated in your browser using the included `qr-lib.js` (QR Code Generator for JavaScript by Kazuhiko Arase, MIT license; see `QR-LICENSE.txt`). No QR service receives the link. A QR code does not itself host or expose the app: it only points to the address you provide.
