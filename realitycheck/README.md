# RealityCheck

RealityCheck is an ultra-modern, AI-powered behavioral tracking and counterfactual simulation dashboard. It helps users log intentional goals, tracks their screen time (via MemBrain MCP), visualizes the "Reality Gap" through an interactive physics-based Cytoscape graph, and generates deep behavioral insights using OpenAI.

The frontend features a stunning, state-of-the-art glassmorphism UI built with **React, Tailwind CSS, and Framer Motion**, complete with 60fps staggered spring animations and a pure CSS aurora background.

## 🚀 Tech Stack

- **Frontend:** React, Vite, TypeScript, Tailwind CSS, Framer Motion, Cytoscape.js, Lucide Icons, React Hot Toast
- **Backend:** Node.js, Express, TypeScript, node-cron
- **Database / Auth:** Supabase (PostgreSQL, Realtime, Edge Auth)
- **AI / Integrations:** OpenAI (GPT-4o), MemBrain MCP (Sub-graph extraction and Memory tracking), Web-Push (Service Worker Notifications)

---

## 🛠️ Setup Instructions

### 1. Database Setup (Supabase)
You need a Supabase project to run RealityCheck.
1. Create a new project on [Supabase.com](https://supabase.com/).
2. Navigate to the SQL Editor in your Supabase dashboard.
3. Run the complete schema definition provided in `supabase_schema.sql`.
4. Run the seed data / migrations provided in `supabase_migration.sql` if applicable.

### 2. Environment Variables
You need to set up `.env` files for both the client and the server.

#### Client (`client/.env`)
Create a file at `client/.env` and add:
```env
VITE_SUPABASE_URL="your-supabase-project-url"
VITE_SUPABASE_ANON_KEY="your-supabase-anon-key"
VITE_API_URL="http://localhost:3000"
```

#### Server (`server/.env`)
Create a file at `server/.env` and add:
```env
PORT=3000
SUPABASE_URL="your-supabase-project-url"
SUPABASE_SERVICE_ROLE_KEY="your-supabase-service-role-key"

OPENAI_API_KEY="your-openai-api-key"

MEMBRAIN_URL="your-membrain-api-url"
MEMBRAIN_BEARER="your-membrain-bearer-token"

# Push Notifications (Generate with 'npx web-push generate-vapid-keys')
VAPID_EMAIL="mailto:your-email@example.com"
VAPID_PUBLIC_KEY="your-vapid-public-key"
VAPID_PRIVATE_KEY="your-vapid-private-key"
```

### 3. Running the Server
The Node.js backend manages the API endpoints, AI processing, cron jobs, and push notifications.

```bash
cd server
npm install
npm run dev
```
The server will start on `http://localhost:3000`.

### 4. Running the Client
The Vite React client powers the high-end Dashboard UI, Graph Visualization, Reality Report, and Simulator.

```bash
cd client
npm install
npm run dev
```
The client will start on `http://localhost:5174` (or `5173`).

---

## 🧠 MemBrain MCP Integration
RealityCheck relies on MemBrain to log real-world application/screen time data continuously. MemBrain acts as a local memory graph running in your IDE environment or OS, tracking behavioral context. 

The backend dynamically fetches `getGraphHubs` and `getGraphNeighborhood` from the MemBrain instance to connect your "Intended Goals" against what you actually did (the tracked screen time) to render the interactive Reality Graph constraint visualization.

## 🎨 UI/UX Design System
*   **Animations:** Global pure Framer Motion spring layouts. Staggered cascade-ins for dynamic lists.
*   **Aurora Engine:** Hand-built CSS ambient background using moving gradient blobs beneath a `.03` opacity SVG noise filter mask.
*   **Glassmorphism:** UI components employ ultra-thin translucent `zinc-950` backdrops (`backdrop-blur-xl`), `1px` high-contrast inset borders, and hover-triggered radiant dropshadows to create a deeply immersive "dark mode Apple VisionOS / Linear" aesthetic.
