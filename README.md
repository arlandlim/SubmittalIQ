# SubmittalIQ v1.2 — Contract Navigator + Submittal Review

Ask your contract documents a question and get the exact clause, page and wording to support your submittal review responses. Works in a web browser, as an installed Windows desktop app, and on your phone. No admin rights are needed.

## New in v1.2
- **Scanned PDFs and photos are read automatically.** Text recognition (OCR) runs on your device for English and Arabic. Pages with no text layer, and JPG/PNG photos of letters, become searchable. Change the language or turn it off in ⚙ Settings. OCR works in the web/installed app, not in the double-clicked copy.
- **Ask about named documents.** If your question names a document by its short name (e.g. "COR 1", "COR 2"), that whole document is sent to the AI. Small projects, like a couple of letters, are sent in full. Each excerpt is labelled with its short name and file name, so comparisons such as "does COR 1 answer COR 2?" work.
- **Numbered paragraphs in letters** ("1. We attach…") are now kept as text and no longer mistaken for headings.
- Documents with almost no readable text show a **no text** tag in the contract structure. Delete them and add them again to read them with OCR.

## Added in v1.1: Review a submittal
Switch to **Review a submittal** at the top of the app for a 4-step guided review:
1. **Upload documents.** Add the submittal and tick the contract documents to check it against.
2. **Review setup.** Choose submittal type, discipline, tone, the AI that reviews, and optionally a second AI to cross-check.
3. **AI findings.** Draft comments, each with its contract reference, page and severity. Edit, reorder, drop or add comments, then pick the approval code (A/B/C/D).
4. **Comment sheet & export.** Export to an Excel comment sheet, a Word response letter, a PDF review report or PowerPoint summary slides, or copy everything.

Without an AI, the **Keyword check** works offline and flags requirement wording it can't find in the submittal. The sample project includes a sample submittal (SUB-MEP-001) to try it on. You can change the code descriptions and your reviewer name in ⚙ Settings.

## What's inside

| Folder or file | What it is |
|---|---|
| `index.html` | The app. Double-click it to run on this PC straight away (offline). |
| `css/`, `js/` | App design and logic (`js/review.js` is the submittal review) |
| `lib/` | Built-in readers for PDF, Word, Excel and PowerPoint, the export tools, and `lib/ocr` (text recognition for scans) |
| `icons/`, `manifest.webmanifest`, `sw.js` | Lets the app install on PC and phone and work offline |

## Option 1: Try it now on this PC
Unzip the folder and double-click **index.html**. It opens in your browser with **Sample Project – My Project** already loaded.

## Option 2: Put it online (web, desktop app and phone), recommended
Use your existing GitHub account, the same way as ExamForge.

1. On github.com, click **+ → New repository**. Name it `SubmittalIQ`, set it to **Public**, and click **Create repository**.
2. Click **uploading an existing file**. Drag in **everything inside** the unzipped `SubmittalIQ` folder: the folders `css`, `js`, `lib`, `icons` and the files `index.html`, `manifest.webmanifest`, `sw.js`, `README.md`. Click **Commit changes**.
3. Go to **Settings → Pages**. Under *Branch*, choose **main** and **/(root)**, then click **Save**.
4. After about 1–2 minutes your app is live at `https://YOUR-USERNAME.github.io/SubmittalIQ/`

Only the app code is public. Your documents, projects, answers and API keys stay on each device and are never uploaded to GitHub.

### Install it
- **Windows PC:** open the address in **Edge or Chrome**, then click **Install** in the app's top bar (or the ⊕ icon in the address bar). It then opens from the Start menu like a normal program and works offline.
- **Android:** open the address in Chrome → ⋮ → **Install app / Add to Home screen**.
- **iPhone:** open the address in Safari → Share → **Add to Home Screen**.

### Updating later
Upload the changed files to the same repository. If you edit `sw.js`, change the `VERSION` line (e.g. `siq-v1.0.1`). Every installed copy then shows **"A new version is ready → Update now"** automatically.

## Connecting AI
Open **Settings (⚙)**. You have three choices:

1. **API keys:** Claude, ChatGPT (OpenAI), Gemini, DeepSeek, Perplexity, or a local server (Ollama / LM Studio). Paste a key and click **Load model list** to pick a current model, then click **Test**.
   - Get keys at console.anthropic.com · platform.openai.com · aistudio.google.com (has a free tier) · platform.deepseek.com · perplexity.ai/settings/api
   - A ChatGPT Plus or Claude Pro subscription does **not** include an API key. API use is billed separately by each provider.
2. **Copy-paste mode** (no key): pick e.g. *Copilot* or *ChatGPT (website)* in the model menu. The app copies a ready prompt containing the matching clauses. You paste the AI's reply back, and every reference is checked against your documents.
3. **Search only:** no AI at all. Shows the best-matching clauses. Works fully offline.

Choose **Compare** in the model menu to run the same question on several AIs and see which clauses they all cite.

## Moving your data between devices
Each device keeps its own data. Use the workspace menu (top left) → **Export backup** → copy the file to the other device → **Import backup**. API keys are not included in backups.

## Good to know
- Scanned PDFs have no text layer. Run OCR first (e.g. in your PDF tool) so they can be searched.
- Old `.doc` / `.ppt` files: save them as `.docx` / `.pptx` or PDF first.
- The app runs locally from `index.html` and also from the web address. These keep **separate** data, so pick one as your main copy (or move data with a backup).
- PDF export uses standard fonts. For Arabic text, export to Word instead.
