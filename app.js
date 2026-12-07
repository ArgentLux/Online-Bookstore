// ==========================================================
// MIMIR'S WELL - app.js
// The browser code. It:
//   - loads the books from the API
//   - manages the shopping cart
//   - sends the cart to the server when "Place Order" is clicked
//   - shows the result that COBOL calculated
// The estimated cart total is only a preview for the customer.
// The real order calculation is done by COBOL.
// ==========================================================

let products = []; // books from the server
let cart = {};     // { bookId: quantity }

const bookGrid = document.getElementById("book-grid");
const cartItems = document.getElementById("cart-items");
const cartTotal = document.getElementById("cart-total");
const cartCount = document.getElementById("cart-count");
const orderResult = document.getElementById("order-result");
const placeOrderBtn = document.getElementById("place-order");

// Show a number as pesos, e.g. 1150 -> ₱1,150
function peso(amount) {
  return "₱" + Number(amount).toLocaleString("en-PH");
}

function findProduct(id) {
  return products.find((book) => book.id === id);
}

// ---------- Load books ----------
async function loadProducts() {
  try {
    const response = await fetch("/api/products");
    products = await response.json();
    keepCartWithinStock();
    showCatalog();
    showCart();
  } catch (error) {
    bookGrid.textContent = "Could not load the books. Is the server running?";
  }
}

// If stock changed, make sure the cart never has more than what is available
function keepCartWithinStock() {
  Object.keys(cart).forEach((key) => {
    const book = findProduct(Number(key));
    if (!book || book.stock === 0) {
      delete cart[key];
    } else if (cart[key] > book.stock) {
      cart[key] = book.stock;
    }
  });
}

// ---------- Show the catalog ----------
function showCatalog() {
  bookGrid.innerHTML = products.map((book) => {
    const inCart = cart[book.id] || 0;
    const canAdd = inCart < book.stock;
    let label = "Add to Cart";
    if (book.stock === 0) label = "Out of Stock";
    else if (!canAdd) label = "All in Cart";

    return `
      <article class="book-card">
        <div class="cover" style="--cover: ${book.color}">
                  <img class="cover-img" src="${book.image}" alt="${book.title}" onerror="this.remove()">
          <span class="cover-author">Book #${book.id}</span>
          <span class="cover-title">${book.title}</span>
          <span class="cover-author">${book.author}</span>
        </div>
        <div class="book-info">
          <h3>${book.title}</h3>
          <p class="author">${book.author}</p>
          <p class="price">${peso(book.price)}</p>
          <p class="stock">${book.stock} in stock</p>
          <button class="btn" data-add="${book.id}" ${canAdd ? "" : "disabled"}>${label}</button>
        </div>
      </article>`;
  }).join("");
}

// ---------- Show the cart ----------
function showCart() {
  const ids = Object.keys(cart).map(Number);
  let estimate = 0;
  let count = 0;

  if (ids.length === 0) {
    cartItems.innerHTML = '<p class="empty">Your cart is empty.</p>';
  } else {
    cartItems.innerHTML = ids.map((id) => {
      const book = findProduct(id);
      const qty = cart[id];
      estimate += book.price * qty; // preview only
      count += qty;
      return `
        <div class="cart-row">
          <div class="cart-name">${book.title}<small>${peso(book.price)} each</small></div>
          <button class="remove" data-remove="${id}" aria-label="Remove ${book.title}">✕</button>
          <div class="qty">
            <button data-minus="${id}" aria-label="Decrease">−</button>
            <span>${qty}</span>
            <button data-plus="${id}" aria-label="Increase">+</button>
          </div>
          <div class="cart-sub">${peso(book.price * qty)}</div>
        </div>`;
    }).join("");
  }

  cartTotal.textContent = peso(estimate);
  cartCount.textContent = count;
}

function refresh() {
  showCatalog();
  showCart();
}

// ---------- Cart actions ----------
function addToCart(id) {
  const book = findProduct(id);
  const inCart = cart[id] || 0;
  if (book && inCart < book.stock) {
    cart[id] = inCart + 1;
  }
  refresh();
}

function changeQuantity(id, change) {
  const book = findProduct(id);
  const newQty = (cart[id] || 0) + change;
  if (newQty < 1) {
    delete cart[id];
  } else if (newQty <= book.stock) {
    cart[id] = newQty;
  }
  refresh();
}

function removeFromCart(id) {
  delete cart[id];
  refresh();
}

// One click listener for each area (looks at which button was clicked)
bookGrid.addEventListener("click", (event) => {
  const id = event.target.dataset.add;
  if (id) addToCart(Number(id));
});

cartItems.addEventListener("click", (event) => {
  const data = event.target.dataset;
  if (data.plus) changeQuantity(Number(data.plus), 1);
  if (data.minus) changeQuantity(Number(data.minus), -1);
  if (data.remove) removeFromCart(Number(data.remove));
});

// ---------- Checkout ----------
function showError(message) {
  orderResult.className = "order-result error";
  orderResult.textContent = message;
  orderResult.hidden = false;
}

// Show the numbers that came back from COBOL
function showSuccess(data) {
  const lines = data.items.map((item) => `
    <div class="line">
      <span>${item.title} × ${item.quantity}</span>
      <span>${peso(item.subtotal)}</span>
    </div>`).join("");

  orderResult.className = "order-result success";
  orderResult.innerHTML = `
    <strong>Order confirmed</strong>
    ${lines}
    <div class="line grand"><span>Grand Total</span><span>${peso(data.grandTotal)}</span></div>
    <p class="small">${data.message}</p>`;
  orderResult.hidden = false;
}

async function placeOrder() {
  // Turn the cart into a list: [{ id: 1, quantity: 2 }, ...]
  const items = Object.keys(cart).map((id) => ({ id: Number(id), quantity: cart[id] }));

  placeOrderBtn.disabled = true;
  try {
    const response = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items })
    });
    const data = await response.json();

    if (data.success) {
      cart = {};
      showSuccess(data);
      await loadProducts(); // refresh the stock numbers
    } else {
      showError(data.message);
    }
  } catch (error) {
    showError("Could not reach the server.");
  }
  placeOrderBtn.disabled = false;
}

placeOrderBtn.addEventListener("click", placeOrder);

// ---------- Reset demo inventory ----------
document.getElementById("reset-btn").addEventListener("click", async () => {
  await fetch("/api/reset", { method: "POST" });
  cart = {};
  orderResult.hidden = true;
  loadProducts();
});

// Start the page
loadProducts();
