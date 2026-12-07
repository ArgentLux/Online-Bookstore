// ==========================================================
// MIMIR'S WELL - server.js
// A plain Node.js server (no Express, no npm packages needed).
// It:
//   1. serves the website files
//   2. gives the browser the list of books
//   3. checks the shape of an order, then runs the COBOL program
//   4. reads COBOL's answer and sends it back as JSON
// NOTE: this file never calculates prices or totals. COBOL does.
// ==========================================================
const http = require("http");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");

const PORT = process.env.PORT || 4173;

// The compiled COBOL program (created by: npm run build:cobol)
const COBOL_PROGRAM = path.join(
  __dirname,
  "backend",
  process.platform === "win32" ? "bookstore.exe" : "bookstore"
);

// ---------- Sample inventory ----------
const ORIGINAL_BOOKS = [
  { id: 1, title: "The Alchemist", author: "Paulo Coelho", price: 350, stock: 10, color: "#4a3a1f", image: "/images/alchemist.jpg" },
  { id: 2, title: "Atomic Habits", author: "James Clear", price: 450, stock: 8, color: "#2f3b36", image: "/images/Atomic-Habits.jpg" },
  { id: 3, title: "Rich Dad Poor Dad", author: "Robert T. Kiyosaki", price: 400, stock: 12, color: "#3b2f2f", image: "/images/rich-dad.jpg" },
  { id: 4, title: "The Psychology of Money", author: "Morgan Housel", price: 380, stock: 10, color: "#2d3345", image: "/images/psychology-of-money.jpg" },
  { id: 5, title: "The Way of Kings", author: "Brandon Sanderson", price: 500, stock: 6, color: "#3d2b3f", image: "/images/the-way-of-kings.jpg" },
  { id: 6, title: "Ikigai", author: "Hector Garcia & Francesc Miralles", price: 320, stock: 9, color: "#2b3f3f", image: "/images/ikigai.jpg" }
];

function copyBooks() {
  return ORIGINAL_BOOKS.map((book) => ({ ...book }));
}

// Current inventory lives in memory (it resets when the server restarts)
let inventory = copyBooks();

function findBook(id) {
  return inventory.find((book) => book.id === id);
}

// ---------- Helper functions for talking to COBOL ----------
function padNumber(number, width) {
  return String(number).padStart(width, "0");
}

// Quantity is sent as sign + 4 digits, e.g. +0002 or -0003
function signedQuantity(quantity) {
  const sign = quantity < 0 ? "-" : "+";
  return sign + padNumber(Math.abs(quantity), 4);
}

// Build the text that COBOL will read from standard input
function makeCobolInput(items) {
  const lines = [padNumber(items.length, 2).padEnd(80)];
  items.forEach((item) => {
    const book = findBook(item.id);
    const line =
      padNumber(book.id, 2) +
      signedQuantity(item.quantity) +
      padNumber(book.price, 5) +
      padNumber(book.stock, 4);
    lines.push(line.padEnd(80));
  });
  return lines.join("\n") + "\n";
}

// Start the COBOL program, give it the input, collect what it prints
function runCobol(inputText, done) {
  if (!fs.existsSync(COBOL_PROGRAM)) {
    return done("COBOL program not found. Compile it first: npm run build:cobol");
  }

  const cobol = spawn(COBOL_PROGRAM);
  let output = "";
  let finished = false;

  function finish(error, result) {
    if (!finished) {
      finished = true;
      done(error, result);
    }
  }

  cobol.stdout.on("data", (chunk) => (output += chunk.toString()));
  cobol.stdin.on("error", () => {}); // ignore pipe errors
  cobol.on("error", () => finish("Could not start the COBOL program."));
  cobol.on("close", () => finish(null, output));

  cobol.stdin.write(inputText);
  cobol.stdin.end();
}

// Turn COBOL's text lines into a simple JavaScript object
function readCobolOutput(output) {
  const lines = output.split("\n").map((line) => line.trim()).filter((line) => line !== "");
  if (lines.length === 0) {
    return { ok: false, message: "COBOL returned no answer." };
  }

  const first = lines[0].split("|");
  if (first[0] === "STATUS" && first[1] === "ERROR") {
    return { ok: false, message: first[2] || "The order was rejected." };
  }
  if (first[0] !== "STATUS" || first[1] !== "OK") {
    return { ok: false, message: "COBOL returned an unexpected answer." };
  }

  const items = [];
  let grandTotal = 0;
  lines.slice(1).forEach((line) => {
    const parts = line.split("|");
    if (parts[0] === "ITEM") {
      items.push({
        id: Number(parts[1]),
        quantity: Number(parts[2]),
        price: Number(parts[3]),
        subtotal: Number(parts[4]),
        remaining: Number(parts[5])
      });
    }
    if (parts[0] === "TOTAL") {
      grandTotal = Number(parts[1]);
    }
  });
  return { ok: true, items, grandTotal };
}

// Check only the SHAPE of the request. Business rules (quantity > 0,
// enough stock, empty cart...) are enforced by COBOL.
function checkRequest(items) {
  if (!Array.isArray(items)) {
    return "The request must contain an items list.";
  }
  const seen = [];
  for (const item of items) {
    if (!item || !Number.isInteger(item.id) || !findBook(item.id)) {
      return "One of the books in the order does not exist.";
    }
    if (!Number.isInteger(item.quantity) || item.quantity < -999 || item.quantity > 9999) {
      return "Quantity must be a whole number.";
    }
    if (seen.includes(item.id)) {
      return "The same book appears twice in the order.";
    }
    seen.push(item.id);
  }
  return null;
}

// ---------- Small web helpers ----------
function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

function sendFile(res, fileName, contentType) {
  fs.readFile(path.join(__dirname, fileName), (error, content) => {
    if (error) {
      res.writeHead(404);
      return res.end("File not found");
    }
    res.writeHead(200, { "Content-Type": contentType });
    res.end(content);
  });
}

// Read the JSON body of a POST request
function readBody(req, callback) {
  let text = "";
  req.on("data", (chunk) => {
    text += chunk;
    if (text.length > 100000) req.destroy(); // too big
  });
  req.on("end", () => {
    try {
      callback(null, text === "" ? {} : JSON.parse(text));
    } catch (error) {
      callback(error);
    }
  });
}

// ---------- API handlers ----------
function handleCheckout(req, res) {
  readBody(req, (error, body) => {
    if (error) {
      return sendJson(res, 400, { success: false, message: "Invalid request." });
    }

    const items = body.items;
    const problem = checkRequest(items);
    if (problem) {
      return sendJson(res, 400, { success: false, message: problem });
    }

    runCobol(makeCobolInput(items), (cobolError, output) => {
      if (cobolError) {
        // 503 = the COBOL program is not available
        return sendJson(res, 503, { success: false, message: cobolError });
      }

      const result = readCobolOutput(output);
      if (!result.ok) {
        // Failed order: inventory is NOT changed
        // 409 = stock conflict, 400 = any other rejected order
        const code = result.message.startsWith("Not enough stock") ? 409 : 400;
        return sendJson(res, code, { success: false, message: result.message });
      }

      // Successful order: save the remaining stock calculated by COBOL
      const lines = result.items.map((item) => {
        const book = findBook(item.id);
        book.stock = item.remaining;
        return {
          id: item.id,
          title: book.title,
          quantity: item.quantity,
          price: item.price,
          subtotal: item.subtotal,
          remaining: item.remaining
        };
      });

      sendJson(res, 200, {
        success: true,
        message: "Order placed! All totals were calculated by the COBOL program.",
        items: lines,
        grandTotal: result.grandTotal
      });
    });
  });
}

// ---------- The server: decides what to do for each address ----------
const server = http.createServer((req, res) => {
  const url = req.url.split("?")[0];

  // Website files
  if (req.method === "GET" && (url === "/" || url === "/index.html")) {
    return sendFile(res, "index.html", "text/html; charset=utf-8");
  }
  if (req.method === "GET" && url === "/styles.css") {
    return sendFile(res, "styles.css", "text/css; charset=utf-8");
  }
  if (req.method === "GET" && url === "/app.js") {
    return sendFile(res, "app.js", "text/javascript; charset=utf-8");
  }

  // API endpoints
  if (req.method === "GET" && url === "/api/products") {
    return sendJson(res, 200, inventory);
  }

  if (req.method === "GET" && url === "/api/status") {
    return sendJson(res, 200, {
      status: "running",
      cobolReady: fs.existsSync(COBOL_PROGRAM),
      totalBooks: inventory.length,
      totalStock: inventory.reduce((sum, book) => sum + book.stock, 0),
      inventory: inventory.map((book) => ({ id: book.id, title: book.title, stock: book.stock }))
    });
  }

  if (req.method === "POST" && url === "/api/checkout") {
    return handleCheckout(req, res);
  }

  if (req.method === "POST" && url === "/api/reset") {
    inventory = copyBooks();
    return sendJson(res, 200, { success: true, message: "Inventory restored.", products: inventory });
  }
  // Book cover images
  if (req.method === "GET" && url.startsWith("/images/")) {
    const name = path.basename(url);
    const types = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
    const type = types[path.extname(name).toLowerCase()] || "application/octet-stream";
    return sendFile(res, "images/" + name, type);
  }
  res.writeHead(404, { "Content-Type": "text/plain" });
  res.end("Not found");
});

// 0.0.0.0 lets GitHub Codespaces forward the port to your browser
server.listen(PORT, "0.0.0.0", () => {
  console.log("MIMIR'S WELL is running at http://localhost:" + PORT);
  if (!fs.existsSync(COBOL_PROGRAM)) {
    console.log("WARNING: COBOL program not compiled yet. Run: npm run build:cobol");
  }
});
