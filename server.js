const express = require('express');
const multer = require('multer');
const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');

const app = express();
const upload = multer({ storage: multer.memoryStorage() });

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_URL;

app.use(express.static('public'));
app.use(express.json());

app.post('/analyze', upload.single('photo'), async (req, res) => {
  try {
    const base64 = req.file.buffer.toString('base64');
    const mimeType = req.file.mimetype || 'image/jpeg';

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 1000,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mimeType, data: base64 } },
            { type: 'text', text: `Ти — система розпізнавання українських документів. Визнач тип документа на фото.

ТИПИ ДОКУМЕНТІВ:
1. "diia" — Електронний паспорт в Дії: скріншот з телефону, додаток "Дія", напис "Паспорт громадянина України", ім'я великими літерами внизу, поле "Номер:"
2. "id" — Пластиковий ID-картка: фізична картка, напис "ПАСПОРТ ГРОМАДЯНИНА УКРАЇНИ / PASSPORT OF THE CITIZEN OF UKRAINE", поля Прізвище/Ім'я/По батькові окремо, поле "Документ №"
3. "foreign" — Закордонний паспорт (або в Дії): напис "Закордонний паспорт", або фізична книжечка з написом "UKRAINE", поле "Запис №" або серія+номер типу AA123456
4. "none" — не є жодним з цих документів

Витягни дані:
- ФІО: "Прізвище Ім'я По-батькові" українською
- Дата народження: формат ДД.ММ.РРРР
- Для "id" і "diia": тільки номер (9 цифр)
- Для "foreign": серія+номер якщо є (AA123456) або тільки номер

Відповідай ТІЛЬКИ JSON:
{"type":"diia|id|foreign|none","name":"","dob":"","doc_num":""}

Якщо поле нечітке — залиш "".` }
          ]
        }]
      })
    });

    const data = await response.json();
    const text = data.content?.map(c => c.text || '').join('').trim();
    const result = JSON.parse(text.replace(/```json|```/g, '').trim());

    if (result.type && result.type !== 'none' && APPS_SCRIPT_URL) {
      const docTypeLabel = {
        diia: 'Електронний паспорт в Дії',
        id: 'Пластиковий ID',
        foreign: 'Закордонний паспорт'
      };
      await fetch(APPS_SCRIPT_URL, {
        method: 'POST',
        body: JSON.stringify({
          docType: docTypeLabel[result.type] || result.type,
          name: result.name,
          dob: result.dob,
          docNum: result.doc_num,
          fileName: req.file.originalname
        })
      });
    }

    res.json({ ok: true, result });
  } catch (e) {
    res.json({ ok: false, error: e.message });
  }
});

app.get('/health', (req, res) => res.json({ ok: true }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
