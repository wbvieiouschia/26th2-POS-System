# Silent / Automatic Receipt Printing

The app already calls `print()` automatically after a sale and shows the receipt on screen.
Browsers normally show a print dialog (destination selection). To print directly to the
default printer without any dialog:

1. Install Google Chrome or Microsoft Edge.
2. Launch the browser in kiosk-printing mode using `start-pos-kiosk.bat`
   (edit the URL/port inside if your server runs elsewhere).
3. In kiosk-printing mode, `window.print()` sends the job straight to the default
   printer without popping up the destination dialog.

Notes:
- Set your thermal/receipt printer as the OS default printer.
- For network/USB thermal printers, install the vendor driver and mark it default.
- If you need raw ESC/POS control (cut paper, open drawer), use a tool like QZ Tray
  instead of browser printing.