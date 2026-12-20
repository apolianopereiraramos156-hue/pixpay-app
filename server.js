require("dotenv").config();
const fs = require("fs");
const path = require("path");
const express = require("express");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");
const QRCode = require("qrcode");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const DATA_FILE = path.join(__dirname, "data.json");

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json());
app.use(cookieParser());
app.use(rateLimit({ windowMs: 60 * 1000, max: 120 }));
app.use(express.static(path.join(__dirname, "public")));

function onlyDigits(v) { return String(v || "").replace(/\D/g, ""); }
function isValidCPF(cpf) {
  const d = onlyDigits(cpf);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  let s = 0;
  for (let i = 0; i < 9; i++) s += Number(d[i]) * (10 - i);
  let d1 = (s * 10) % 11; if (d1 === 10) d1 = 0;
  if (d1 !== Number(d[9])) return false;
  s = 0;
  for (let i = 0; i < 10; i++) s += Number(d[i]) * (11 - i);
  let d2 = (s * 10) % 11; if (d2 === 10) d2 = 0;
  return d2 === Number(d[10]);
}
function tlv(id, v) { const s = String(v); return id + String(s.length).padStart(2, "0") + s; }
function crc16(p) {
  let c = 0xffff;
  for (let i = 0; i < p.length; i++) {
    c ^= p.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c.toString(16).toUpperCase().padStart(4, "0");
}
function buildPixEmv({ key, amountCents, merchantName, merchantCity, txid }) {
  const name = String(merchantName || "PIX PAY").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().slice(0, 25) || "PIX PAY";
  const city = String(merchantCity || "REDUTO").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().slice(0, 15) || "REDUTO";
  const tx = String(txid || "***").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";
  const acc = tlv("26", tlv("00", "br.gov.bcb.pix") + tlv("01", key));
  const amt = (Number(amountCents) / 100).toFixed(2);
  const base = tlv("00","01") + acc + tlv("52","0000") + tlv("53","986") + tlv("54",amt) + tlv("58","BR") + tlv("59",name) + tlv("60",city) + tlv("62",tlv("05",tx)) + "6304";
  return base + crc16(base);
}
function loadData() {
  const defaultConfig = {
    pixKey: onlyDigits(process.env.PIX_KEY || "12833629613"),
    merchantName: process.env.MERCHANT_NAME || "PIX PAY",
    merchantCity: process.env.MERCHANT_CITY || "REDUTO"
  };
  if (!fs.existsSync(DATA_FILE)) {
    const init = {
      config: defaultConfig,
      products: [
        { id: "p1", name: "Item Exemplo 1", priceCents: 2500 },
        { id: "p2", name: "Item Exemplo 2", priceCents: 4990 }
      ],
      orders: []
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(init, null, 2));
    return init;
  }
  const d = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  d.config = Object.assign({}, defaultConfig, d.config || {});
  d.products = Array.isArray(d.products) ? d.products : [];
  d.orders = Array.isArray(d.orders) ? d.orders : [];
  return d;
}
function saveData(d) { fs.writeFileSync(DATA_FILE, JSON.stringify(d, null, 2)); }

app.get("/api/config", (req, res) => {
  const { pixKey, merchantName, merchantCity } = loadData().config;
  const digits = onlyDigits(pixKey);
  res.json({
    pixKeyMasked: digits.length === 11 ? `***.${digits.slice(3,6)}.${digits.slice(6,9)}-**` : "",
    hasCpfKey: isValidCPF(digits),
    merchantName,
    merchantCity
  });
});

app.put("/api/config", (req, res) => {
  const { pixKey, merchantName, merchantCity } = req.body || {};
  const digits = onlyDigits(pixKey);
  if (!isValidCPF(digits)) return res.status(400).json({ error: "Informe um CPF valido (11 digitos)" });
  const data = loadData();
  data.config = {
    pixKey: digits,
    merchantName: String(merchantName || data.config.merchantName || "PIX PAY").trim().slice(0, 25),
    merchantCity: String(merchantCity || data.config.merchantCity || "REDUTO").trim().slice(0, 15)
  };
  saveData(data);
  res.json({
    ok: true,
    pixKeyMasked: `***.${digits.slice(3,6)}.${digits.slice(6,9)}-**`,
    merchantName: data.config.merchantName,
    merchantCity: data.config.merchantCity
  });
});

app.get("/api/products", (req, res) => res.json(loadData().products));
app.post("/api/products", (req, res) => {
  const { name, priceReais } = req.body || {};
  const cents = Math.round(Number(String(priceReais || "").replace(",", ".")) * 100);
  if (!String(name || "").trim() || !Number.isFinite(cents) || cents <= 0) {
    return res.status(400).json({ error: "Nome e valor validos sao obrigatorios" });
  }
  const data = loadData();
  const product = { id: "p_" + Date.now(), name: String(name).trim(), priceCents: cents };
  data.products.push(product);
  saveData(data);
  res.status(201).json(product);
});

app.get("/api/orders", (req, res) => res.json([...loadData().orders].sort((a,b) => String(b.createdAt).localeCompare(String(a.createdAt)))));

app.post("/api/pix", async (req, res) => {
  const { productId } = req.body || {};
  const data = loadData();
  const product = data.products.find((p) => p.id === productId);
  if (!product) return res.status(404).json({ error: "Produto nao encontrado" });
  const key = onlyDigits(data.config.pixKey || "");
  if (!isValidCPF(key)) return res.status(400).json({ error: "Configure uma chave CPF valida em Configuracoes PIX" });
  const id = "ord_" + Date.now();
  const payload = buildPixEmv({ key, amountCents: product.priceCents, merchantName: data.config.merchantName, merchantCity: data.config.merchantCity, txid: id });
  const qrDataUrl = await QRCode.toDataURL(payload);
  const order = { id, productId: product.id, productName: product.name, amountCents: product.priceCents, pixKeyMasked: `***.${key.slice(3,6)}.${key.slice(6,9)}-**`, status: "pending", payload, qrDataUrl, createdAt: new Date().toISOString() };
  data.orders.push(order);
  saveData(data);
  res.json({ order, payload, qrDataUrl });
});

app.patch("/api/orders/:id/pay", (req, res) => {
  const data = loadData();
  const order = data.orders.find((o) => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: "Pedido nao encontrado" });
  order.status = "paid";
  order.paidAt = new Date().toISOString();
  saveData(data);
  res.json({ order });
});

app.listen(PORT, "127.0.0.1", () => console.log(`pixpay-app rodando em http://127.0.0.1:${PORT}`));
