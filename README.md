# TestLab Shop
Gyakorló alkalmazás UI és API automata tesztekhez.

## Tesztfiókok
| Felhasználó | Jelszó | Viselkedés |
|---|---|---|
| admin | Admin123! | termék felvétele és törlése |
| user | User123! | 403 az admin műveletekre |
| locked | Locked123! | 423 zárolt fiók |

## API
- `POST /api/login` `{username,password}` → token (`Authorization: Bearer <token>`)
- `GET /api/me`, `GET /api/health`, `POST /api/reset`
- `GET /api/products?search=&category=&sort=name|price&page=&limit=`
- `GET /api/products/:id`
- `POST /api/products`, `PUT|PATCH|DELETE /api/products/:id` (admin)
- `GET /api/slow?ms=3000`, `GET /api/flaky` (minden 3. hívás sikeres), `GET /api/status/418`

Az adatok memóriában vannak: újraindításkor alaphelyzetbe állnak. A `reset` és a `flaky` számláló közös, ezért az ezeket használó tesztek ne fussanak párhuzamosan.

