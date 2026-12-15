# No Way to Escape Website

รัน Worker และ D1 จำลองจากโฟลเดอร์ `backend` ในเทอร์มินัลแรก

```powershell
npm.cmd ci
npx.cmd --no-install wrangler d1 migrations apply noway-db --local
npx.cmd --no-install wrangler dev --local --ip 127.0.0.1 --port 8787
```

รันเว็บไซต์จากโฟลเดอร์ `website` ในอีกเทอร์มินัล แล้วเปิด `http://localhost:5173`

```powershell
npm.cmd ci
npm.cmd run dev
```

Vite ส่งคำขอ `/api/` ไปที่ Worker บนพอร์ต 8787 ระหว่างพัฒนาและ preview หากรัน Worker ที่ URL อื่น ให้กำหนด `NOWAY_WORKER_URL` ใน `website/.env.local` หรือ environment ของ Vite เช่น `http://127.0.0.1:8790`

สำหรับ production ให้ build ด้วย `npm.cmd run build` แล้วเสิร์ฟ `website/dist` ผ่าน HTTPS โดยส่งต่อ `/api/` จาก origin เดียวกันไปยัง Cloudflare Worker พร้อมคง header `Cookie` และ `Set-Cookie` ไว้
