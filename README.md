# MIMIR'S WELL – COBOL-Powered Online Bookstore

*Where Every Page Holds Wisdom.*

A simple student project: customers browse books, fill a cart and place an order. A **real COBOL program** validates the order and calculates the totals.

## Objectives
- Build a small website (HTML, CSS, JavaScript).
- Build a REST API with plain Node.js (no extra packages).
- Run a compiled GnuCOBOL program from Node.js and use its answer.
- Show that COBOL, not JavaScript, does the business calculations.

## Technologies
HTML5 · CSS3 · Vanilla JavaScript · Node.js (built-in `http` module, no npm packages) · GnuCOBOL (`cobc`)

## Folder structure
```
mimirs-well/
├── .devcontainer/
│   ├── devcontainer.json   Codespaces setup
│   └── Dockerfile          installs the GnuCOBOL compiler
├── backend/
│   └── bookstore.cbl       COBOL: validation and calculations
├── scripts/
│   └── build-cobol.sh      compiles the COBOL program
├── .gitignore
├── app.js                  browser logic (cart, calls the API)
├── index.html              page structure (catalog, cart, checkout)
├── package.json            npm start / npm run build:cobol
├── README.md
├── server.js               Node API + runs the COBOL program
└── styles.css              dark MIMIR'S WELL design
```
There is no `node_modules` folder: the server uses only what Node.js already includes, so there is nothing to install.

## Architecture
```
BROWSER (app.js) → NODE API (server.js) → COBOL (bookstore) → NODE API → BROWSER
```
1. Customer clicks **Place Order**; `app.js` sends the cart as JSON to `POST /api/checkout`.
2. `server.js` checks the request shape and writes fixed-width text lines.
3. Node starts the `bookstore` program and sends those lines to its **standard input**.
4. COBOL validates, calculates subtotals, grand total and remaining stock, and prints lines such as `ITEM|01|0002|00350|000000700|0008` and `TOTAL|000001150` to **standard output**.
5. Node reads those lines, updates inventory (only if COBOL said OK), and replies with JSON.
6. `app.js` shows what COBOL calculated.

**Why COBOL is truly responsible:** `server.js` and `app.js` never multiply prices or add totals for the order. The subtotals, grand total and remaining stock come from the `COMPUTE` statements in `bookstore.cbl`. (The cart panel shows an *estimated* total as a preview only, and says so.) If the COBOL program is not compiled, checkout fails.

**Who checks what:** Node checks the request *shape* (valid list, existing book IDs, whole numbers, no duplicates). COBOL enforces the *business rules*: cart not empty, quantity greater than zero, quantity not above stock, valid price and ID.

## Installation and running

### GitHub Codespaces (recommended)
1. Push this folder to a GitHub repository (or fork/upload it).
2. Click **Code → Codespaces → Create codespace on main**.
3. Wait for setup. It installs GnuCOBOL and compiles the COBOL program automatically.
4. In the terminal run:
   ```
   npm start
   ```
5. Open port **4173** when Codespaces offers it (or use the **Ports** tab).

There is no `npm install` step. If the automatic compile did not happen, run:
```
npm run build:cobol
```
(this runs `cobc -x -free -o backend/bookstore backend/bookstore.cbl`). Check that `backend/bookstore` exists with `ls backend`.

On your own computer: install Node.js and GnuCOBOL (`sudo apt-get install gnucobol` or `brew install gnucobol`), then run `npm run build:cobol`, `npm start`, and open `http://localhost:4173`.

> GitHub does **not** run COBOL by itself. `bookstore.cbl` must be compiled with `cobc` into the `backend/bookstore` program first. Recompile after every change to the `.cbl` file. (`npm run build:cobol` runs the same compile command.)

## API endpoints
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/products` | List books and stock |
| POST | `/api/checkout` | Send cart; COBOL validates and calculates; stock updates on success. Errors: 400 invalid order, 409 not enough stock, 503 COBOL not compiled |
| POST | `/api/reset` | Restore the original stock |
| GET | `/api/status` | App status, whether COBOL is compiled, current stock |

Stock is kept in memory, so it also resets when the server restarts.

## Sample checkout calculation
| Book | Price | Qty | Subtotal |
|---|---|---|---|
| The Alchemist | ₱350 | 2 | ₱700 |
| Atomic Habits | ₱450 | 1 | ₱450 |
| **Grand Total** | | | **₱1,150** |

## Testing
Use the website, or these terminal commands (second terminal, server running).

**Test 1 – Successful checkout**
```
curl -X POST localhost:4173/api/checkout -H "Content-Type: application/json" \
  -d '{"items":[{"id":1,"quantity":2},{"id":2,"quantity":1}]}'
```
Expected: `success: true`, subtotals 700 and 450, `grandTotal: 1150`, remaining stock 8 and 7. Check `curl localhost:4173/api/products`: stock decreased.

**Test 2 – Insufficient stock**
```
curl -X POST localhost:4173/api/checkout -H "Content-Type: application/json" \
  -d '{"items":[{"id":5,"quantity":50}]}'
```
Expected: `{"success":false,"message":"Not enough stock for Book ID 05. Only 6 left."}`. Stock unchanged. (The website itself stops you from adding more than the stock, so use curl for this test.)

**Test 3 – Invalid quantity**
```
curl -X POST localhost:4173/api/checkout -H "Content-Type: application/json" \
  -d '{"items":[{"id":1,"quantity":0}]}'
```
Expected: `"Quantity must be greater than zero."` (try `-3` too).

**Test 4 – Empty cart**
```
curl -X POST localhost:4173/api/checkout -H "Content-Type: application/json" -d '{"items":[]}'
```
Expected: `"Your cart is empty. Please add a book first."` (you can also click Place Order with an empty cart).

**Test 5 – Reset inventory**
```
curl -X POST localhost:4173/api/reset
```
Expected: `success: true`; all stock back to 10, 8, 12, 10, 6, 9.

## Classroom presentation guide
1. **What it does:** an online bookstore where you add books to a cart and place an order.
2. **User interface:** `index.html` is the structure, `styles.css` the dark design, `app.js` loads books, handles the cart buttons and sends the order.
3. **Node.js server:** `server.js` serves the page, offers the API, and is the "middleman" between the browser and COBOL.
4. **What is an API?** A set of web addresses (like `/api/products`) the browser can call to ask for data or send data; the answer comes back as JSON.
5. **Node ↔ COBOL:** Node starts the compiled `bookstore` program, writes the order to its standard input, and reads the lines it prints to standard output.
6. **How COBOL calculates:** it reads each book line, validates it, then `COMPUTE subtotal = quantity * price`, adds subtotals into the grand total, and computes remaining stock.
7. **Inventory updates:** only when COBOL answers `STATUS|OK` does Node save COBOL's remaining-stock numbers. Failed orders change nothing.
8. **Proof it is real COBOL:** stop the server, delete the `backend/bookstore` file, restart and try to check out: it fails with "COBOL program not found." Compile again and it works. You can also show `backend/bookstore.cbl` and the terminal output of Test 1.
