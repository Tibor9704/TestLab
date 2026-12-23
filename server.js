const http = require('http'), fs = require('fs'), path = require('path'), { randomUUID } = require('crypto');
const users = { admin: { pw: 'Admin123!', role: 'admin' }, user: { pw: 'User123!', role: 'user' }, locked: { pw: 'Locked123!', role: 'user', locked: true } };
const names = ['Keyboard', 'Mouse', 'Monitor', 'Headset', 'Webcam', 'Laptop stand', 'USB hub', 'Microphone', 'Desk lamp', 'Chair', 'SSD', 'Router'];
let products, nextId, tokens = new Map(), flaky = 0;
function reset() { products = names.map((n, i) => ({ id: i + 1, name: n, price: (i * 37 % 90 + 10) * 500, category: i % 3 ? 'accessory' : 'hardware', stock: i % 5 })); nextId = 13; flaky = 0; }
reset();
const send = (res, code, body, h = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...h }); res.end(body === undefined ? '' : JSON.stringify(body)); };
const fail = (res, code, error, details) => send(res, code, { error, details });
function read(req) { return new Promise((ok, no) => { let d = ''; req.on('data', c => { d += c; if (d.length > 1e5) { d = ''; req.destroy(); } }); req.on('end', () => { try { const v = d ? JSON.parse(d) : {}; v && typeof v === 'object' ? ok(v) : no() } catch { no() } }); }); }
function validate(b, partial) {
    const e = [];
    if ((!partial || 'name' in b) && (typeof b.name !== 'string' || !b.name.trim() || b.name.length > 50)) e.push('name: 1-50 characters');
    if ((!partial || 'price' in b) && !(Number.isFinite(b.price) && b.price > 0)) e.push('price: positive number');
    if ('stock' in b && !(Number.isInteger(b.stock) && b.stock >= 0)) e.push('stock: integer >= 0');
    if ('category' in b && !['hardware', 'accessory'].includes(b.category)) e.push('category: hardware|accessory');
    return e;
}
http.createServer(async (req, res) => {
    try {
        const url = new URL(req.url, 'http://x'), p = url.pathname, q = url.searchParams, m = req.method;
        if (!p.startsWith('/api')) {
            if (p === '/' || p === '/frame' || p === '/newtab') {
                res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
                if (p === '/frame') return res.end('<button onclick="this.textContent=\'Clicked\'">Button in iframe</button>');
                if (p === '/newtab') return res.end('<h1>New tab page</h1>');
                return res.end(fs.readFileSync(path.join(__dirname, 'public/index.html')));
            }
            return fail(res, 404, 'Not found');
        }
        let body = {};
        if (['POST', 'PUT', 'PATCH'].includes(m)) { try { body = await read(req) } catch { return fail(res, 400, 'Invalid JSON') } }
        const user = tokens.get((req.headers.authorization || '').replace('Bearer ', ''));
        if (p === '/api/health') return send(res, 200, { status: 'ok' });
        if (p === '/api/reset' && m === 'POST') { reset(); return send(res, 200, { status: 'reset' }); }
        if (p === '/api/login' && m === 'POST') {
            const u = Object.hasOwn(users, body.username) ? users[body.username] : null;
            if (!u || u.pw !== body.password) return fail(res, 401, 'Wrong username or password');
            if (u.locked) return fail(res, 423, 'Account is locked');
            const token = randomUUID(); tokens.set(token, { username: body.username, role: u.role });
            if (tokens.size > 500) tokens.delete(tokens.keys().next().value);
            return send(res, 200, { token, role: u.role });
        }
        if (p === '/api/me') return user ? send(res, 200, user) : fail(res, 401, 'Missing or invalid token');
        if (p === '/api/slow') { const ms = Math.min(Math.max(+q.get('ms') || 2000, 0), 10000); return setTimeout(() => send(res, 200, { waited: ms }), ms); }
        if (p === '/api/flaky') return ++flaky % 3 ? fail(res, 503, 'Temporary error') : send(res, 200, { status: 'ok' });
        const st = p.match(/^\/api\/status\/([2-5]\d\d)$/);
        if (st) return send(res, +st[1], { code: +st[1] });
        const mt = p.match(/^\/api\/products(?:\/(\d+))?$/);
        if (!mt) return fail(res, 404, 'Not found');
        const id = mt[1] && +mt[1], item = products.find(x => x.id === id);
        if (m === 'GET') {
            if (id) return item ? send(res, 200, item) : fail(res, 404, 'Product not found');
            let list = products.filter(x => x.name.toLowerCase().includes((q.get('search') || '').toLowerCase()) && (!q.get('category') || x.category === q.get('category')));
            const s = q.get('sort'); if (s === 'name') list.sort((a, b) => a.name.localeCompare(b.name)); if (s === 'price') list.sort((a, b) => a.price - b.price);
            const page = Math.max(parseInt(q.get('page')) || 1, 1), limit = Math.min(Math.max(parseInt(q.get('limit')) || 5, 1), 50);
            return send(res, 200, { items: list.slice((page - 1) * limit, page * limit), total: list.length, page, limit });
        }
        if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(m) || (m === 'POST') === !!id) return fail(res, 405, 'Method not allowed');
        if (!user) return fail(res, 401, 'Missing or invalid token');
        if (user.role !== 'admin') return fail(res, 403, 'Admin only');
        if (id && !item) return fail(res, 404, 'Product not found');
        if (m === 'DELETE') { products = products.filter(x => x !== item); return send(res, 204); }
        const errors = validate(body, m === 'PATCH');
        if (errors.length) return fail(res, 422, 'Validation failed', errors);
        if (body.name && products.some(x => x !== item && x.name.toLowerCase() === body.name.toLowerCase())) return fail(res, 409, 'Name already exists');
        const data = {}; for (const k of ['name', 'price', 'category', 'stock']) if (k in body) data[k] = body[k];
        if (m === 'POST') {
            if (products.length >= 200) return fail(res, 409, 'Product limit reached');
            const n = { id: nextId++, category: 'accessory', stock: 0, ...data }; products.push(n); return send(res, 201, n, { Location: '/api/products/' + n.id });
        }
        Object.assign(item, m === 'PUT' ? { category: 'accessory', stock: 0, ...data } : data); return send(res, 200, item);
    } catch (e) { fail(res, 500, 'Server error') }
}).listen(process.env.PORT || 3000, () => console.log('TestLab running on port ' + (process.env.PORT || 3000)));
