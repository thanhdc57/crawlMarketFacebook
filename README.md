# Facebook Marketplace Crawler

Node.js crawler de tim san pham tren Facebook Marketplace, loc theo gia, va xuat ket qua ra file Excel.

## Tinh nang

- Tim san pham theo tu khoa, vi du `iphone 13`.
- Hoac dung full URL Marketplace search, vi du URL da co san tren trinh duyet.
- Loc ket qua theo gia toi thieu va toi da.
- Xuat file `.xlsx` gom tieu de, gia, gia quy doi so, dia diem, va URL listing co the click truc tiep.
- Luu session Facebook bang Chromium persistent profile de khong phai dang nhap moi lan.
- Tu dong tiep tuc cuon va tai them ket qua cho den khi dat `--limit` hoac khong con item moi.
- Co the mo tung trang item de lay them chi tiet nhu mo ta, tinh trang, danh muc, vi tri dang ban, va anh dai dien.
- Lenh `crawl` mac dinh chay headless, khong mo cua so browser.

## Yeu cau

- Node.js 22+
- Tai khoan Facebook co truy cap Marketplace
- Chromium cho Playwright

## Cai dat

```bash
npm install
npm run install:browser
Copy-Item .env.example .env
```

## Dang nhap Facebook

Chay lenh sau de mo Chromium va luu session:

```bash
npm run login
```

Sau khi cua so Chromium mo ra:

1. Dang nhap Facebook.
2. Mo Facebook Marketplace.
3. Quay lai terminal va nhan `Enter`.

Session se duoc luu trong thu muc `.browser/facebook-profile`.

Luu y: lenh `login` mac dinh van mo browser de ban dang nhap. Chi lenh `crawl` moi mac dinh chay nen.

## Crawl du lieu

Vi du tim `iphone 13`, loc gia tu `500.000` den `1.000.000 VND`, va lay toi da `100` ket qua:

```bash
npm run crawl -- -- --query "iphone 13" --min-price 500000 --max-price 1000000 --limit 100
```

Tren PowerShell Windows, neu npm nuot mat cac option `--query` / `--max-price`, hay dung them mot dau `--` nua:

```bash
npm run crawl -- -- --query "iphone 13" --min-price 500000 --max-price 1000000 --limit 100
```

Hoac goi truc tiep:

```bash
node src/cli.js crawl --query "iphone 13" --min-price 500000 --max-price 1000000 --limit 100
```

Hoac dung URL Marketplace co san:

```bash
npm run crawl -- --search-url "https://web.facebook.com/marketplace/106388046062960/search?query=redmi%20note%208" --limit 100
```

Tat crawl chi tiet de chay nhanh hon:

```bash
npm run crawl -- --search-url "https://web.facebook.com/marketplace/106388046062960/search?query=redmi%20note%208" --include-details false --limit 100
```

Mac dinh file Excel se duoc ghi vao thu muc `output/`.

## Tham so tai them ket qua

- `--limit`: so listing can xuat ra toi da.
- `--min-price`: chi lay item co gia >= muc nay.
- `--max-price`: chi lay item co gia <= muc nay.
- `--max-scrolls`: gioi han an toan cho so vong lazy load, mac dinh `100`.
- `--max-stagnant-rounds`: dung sau N vong khong tim thay item moi, mac dinh `5`.
- `--scroll-pause-ms`: thoi gian cho Marketplace tai them sau moi vong, mac dinh `2000`.
- `--include-details`: mo trang chi tiet cua tung item, mac dinh `true`.
- `--detail-delay-ms`: thoi gian nghi giua cac lan mo item chi tiet, mac dinh `800`.
- `--headless`: mac dinh `true` cho `crawl`, nen browser se chay nen khong hien cua so.

## Cau hinh URL tim kiem

Facebook Marketplace thay doi URL va DOM kha thuong xuyen. Mac dinh project dung:

```text
https://web.facebook.com/marketplace/106388046062960/search?query={query}
```

URL nay duoc set tu mot trang Marketplace Viet Nam ma chung ta da xac minh co listing item trong DOM.

Neu ban muon bo loc theo khu vuc Viet Nam cu the, hay mo Marketplace bang tay, thuc hien mot lan tim kiem, sau do copy URL ket qua va thay phan keyword bang `{query}`.

Vi du:

```text
https://web.facebook.com/marketplace/106388046062960/search?query={query}
```

Sau do chay:

```bash
npm run crawl -- --query "xe may" --search-url-template "https://web.facebook.com/marketplace/106388046062960/search?query={query}"
```

## Dinh dang Excel

Moi dong trong file Excel co cac cot:

- `stt`
- `title`
- `price_text`
- `price_vnd`
- `price_vnd_formatted`
- `location`
- `availability`
- `category`
- `subcategory`
- `condition`
- `listed_at`
- `listed_time`
- `location_detail`
- `location_note`
- `seller_name`
- `description`
- `image_url`
- `detail_fetched`
- `detail_error`
- `url`
- `raw_text`
- `detail_raw_text`

## Luu y thuc te

- Facebook co the thay doi HTML bat ky luc nao, nen selector co the can cap nhat sau nay.
- Neu Facebook bat dang nhap lai hoac checkpoint, chay `npm run login` truoc roi crawl lai.
- Mot so listing khong co gia ro rang se khong vuot qua bo loc gia.
- "Tat ca item" o day co nghia la tool se tiep tuc lazy-load toi khi dat limit hoac trang khong con tra them listing moi. Neu Facebook chi hien thi mot phan ket qua do session, khu vuc, hoac anti-bot, tool khong the vuot qua gioi han do.
- `seller_name` co the de trong neu Facebook khong hien thong tin nguoi ban trong DOM cho session hien tai.
- Hay su dung co trach nhiem va tuan thu dieu khoan cua nen tang ma ban truy cap.
