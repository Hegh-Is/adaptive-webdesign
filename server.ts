import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

interface AdaptRequestBody {
  goal?: 'quick_read' | 'balanced' | 'deep_study';
  energy?: 'low' | 'medium' | 'high';
  skill?: 'beginner' | 'intermediate' | 'advanced';
  domain?: string;
}

const SYSTEM_INSTRUCTION = `Դուք AdaptivePedagogy Extension համակարգի ԱԲ կոգնիտիվ ադապտացիայի շերտն եք (Human-Computer Interaction, Cognitive Load Theory, Explainable AI)։
Ձեր խնդիրն է վերլուծել օգտվողի պատասխանները (ընթացիկ նպատակ, էներգիայի/հոգնածության մակարդակ, թեմատիկ հմտության մակարդակ) և վերադարձնել խիստ կառուցվածքային JSON պրոֆիլ՝ ըստ հետևյալ կանոնների.

1. profile_id-ն պետք է լինի 3 տարբերակներից մեկը՝
   - "low_energy_quick_read": երբ էներգիան ցածր/հոգնած է ԿԱՄ նպատակը արագ ծանոթացում է, ԿԱՄ սկսնակ է և հոգնած։
   - "high_energy_deep_study": երբ էներգիան բարձր է և նպատակը խորը ուսումնասիրություն է կամ փորձառու է։
   - "standard": միջին, հավասարակշռված վիճակների համար։

2. Ադապտացիոն պարամետրերի մատրիցա՝
   - low_energy_quick_read:
     * classes_to_add: ["ap-mode-calm", "ap-mode-large-text", "ap-mode-focus"]
     * font_scale: 1.15 - 1.20
     * line_height: 1.75 - 1.85
     * max_width_px: 720 - 760
     * color_scheme: "calm_warm"
     * secondary_blocks: "hidden"
   - standard:
     * classes_to_add: ["ap-mode-standard"]
     * font_scale: 1.0
     * line_height: 1.5
     * max_width_px: 1120
     * color_scheme: "standard"
     * secondary_blocks: "default"
   - high_energy_deep_study:
     * classes_to_add: ["ap-mode-deep", "ap-mode-high-contrast"]
     * font_scale: 0.95 - 1.0
     * line_height: 1.4 - 1.5
     * max_width_px: 1360
     * color_scheme: "high_contrast"
     * secondary_blocks: "expanded"

3. explanation_xai դաշտը պետք է լինի մարդկային, հստակ հայերենով.
   - summary: կարճ վերնագիր (օր.՝ «Պարզեցված և հանգստացնող ընթերցման ռեժիմ»)։
   - reasons: 3 կոնկրետ, բնական հայերեն նախադասություն, որոնք ուղղակիորեն կապում են օգտվողի տված պատասխանները կիրառված տիպոգրաֆիկ, գունային և կառուցվածքային փոփոխությունների հետ՝ հիմնվելով Կոգնիտիվ ծանրաբեռնվածության տեսության վրա (Cognitive Load Theory):`;

async function startServer() {
  const app = express();
  app.use(express.json());

  app.use('/api', (_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (_req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post('/api/adapt', async (req, res) => {
    const startTime = Date.now();
    const body = (req.body || {}) as AdaptRequestBody;
    const goal = body.goal ?? 'balanced';
    const energy = body.energy ?? 'medium';
    const skill = body.skill ?? 'intermediate';
    const domain = body.domain ?? 'webdesign-lab.edu';

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error: 'GEMINI_API_KEY կազմաձևված չէ սերվերում։ Անցեք տեղային կանոնահեն ռեժիմի (NFR-3) կամ կարգավորեք բանալին։',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const goalLabels: Record<string, string> = {
        quick_read: 'Արագ ծանոթացում (հիմնական միտքը արագ տեսնել)',
        balanced: 'Հավասարակշռված ուսուցում',
        deep_study: 'Խորը ուսումնասիրություն (մանրամասն տեխնիկական վերլուծություն)',
      };
      const energyLabels: Record<string, string> = {
        low: 'Հոգնած / կոգնիտիվ գերբեռնված',
        medium: 'Միջին կենտրոնացում',
        high: 'Բարձր էներգիա և թարմ ուշադրություն',
      };
      const skillLabels: Record<string, string> = {
        beginner: 'Սկսնակ Վեբ դիզայնում',
        intermediate: 'Միջին մակարդակ',
        advanced: 'Փորձառու մասնագետ',
      };

      const userPrompt = `Դոմեն՝ ${domain}
Օգտվողի ընթացիկ նպատակը՝ ${goalLabels[goal] || goal}
Էներգիայի և կենտրոնացման մակարդակը՝ ${energyLabels[energy] || energy}
Թեմատիկ հմտության մակարդակը՝ ${skillLabels[skill] || skill}

Գեներացրու խիստ JSON ադապտացիոն պրոֆիլը և հայերեն XAI բացատրությունը։`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: userPrompt,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              profile_id: {
                type: Type.STRING,
                description: 'Must be one of: low_energy_quick_read, standard, high_energy_deep_study',
              },
              classes_to_add: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              typography: {
                type: Type.OBJECT,
                properties: {
                  font_scale: { type: Type.NUMBER },
                  line_height: { type: Type.NUMBER },
                  max_width_px: { type: Type.INTEGER },
                },
                required: ['font_scale', 'line_height', 'max_width_px'],
              },
              color_scheme: {
                type: Type.STRING,
                description: 'Must be one of: calm_warm, standard, high_contrast',
              },
              secondary_blocks: {
                type: Type.STRING,
                description: 'Must be one of: hidden, default, expanded',
              },
              explanation_xai: {
                type: Type.OBJECT,
                properties: {
                  summary: { type: Type.STRING },
                  reasons: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: ['summary', 'reasons'],
              },
            },
            required: [
              'profile_id',
              'classes_to_add',
              'typography',
              'color_scheme',
              'secondary_blocks',
              'explanation_xai',
            ],
          },
        },
      });

      let rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Դատարկ պատասխան Gemini մոդելից');
      }
      if (rawText.startsWith('```')) {
        rawText = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
      }

      const rawParsed = JSON.parse(rawText) as Record<string, unknown>;
      const validProfileIds = ['low_energy_quick_read', 'standard', 'high_energy_deep_study'] as const;
      const validColorSchemes = ['calm_warm', 'calm_dark', 'standard', 'high_contrast'] as const;
      const validSecondaryModes = ['hidden', 'default', 'expanded'] as const;

      const profileId = validProfileIds.includes(rawParsed.profile_id as (typeof validProfileIds)[number])
        ? (rawParsed.profile_id as (typeof validProfileIds)[number])
        : energy === 'low' || (goal === 'quick_read' && energy !== 'high')
          ? 'low_energy_quick_read'
          : energy === 'high' && (goal === 'deep_study' || skill === 'advanced')
            ? 'high_energy_deep_study'
            : 'standard';

      const rawTypo = (rawParsed.typography ?? {}) as Record<string, unknown>;
      const clamp = (val: unknown, min: number, max: number, fallback: number) => {
        const num = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
        return Math.min(max, Math.max(min, num));
      };

      const defaultScale = profileId === 'low_energy_quick_read' ? 1.18 : profileId === 'high_energy_deep_study' ? 0.96 : 1.0;
      const defaultLine = profileId === 'low_energy_quick_read' ? 1.8 : profileId === 'high_energy_deep_study' ? 1.45 : 1.55;
      const defaultWidth = profileId === 'low_energy_quick_read' ? 740 : profileId === 'high_energy_deep_study' ? 1360 : 1200;

      const rawXai = (rawParsed.explanation_xai ?? {}) as Record<string, unknown>;
      const reasons = Array.isArray(rawXai.reasons)
        ? rawXai.reasons.filter((r): r is string => typeof r === 'string' && r.trim().length > 0).slice(0, 5)
        : [];

      const profile = {
        profile_id: profileId,
        classes_to_add: Array.isArray(rawParsed.classes_to_add)
          ? rawParsed.classes_to_add.filter((c): c is string => typeof c === 'string' && /^ap-[a-z0-9-]+$/.test(c))
          : profileId === 'low_energy_quick_read'
            ? ['ap-mode-calm', 'ap-mode-large-text', 'ap-mode-focus']
            : profileId === 'high_energy_deep_study'
              ? ['ap-mode-deep', 'ap-mode-high-contrast']
              : ['ap-mode-standard'],
        typography: {
          font_scale: Number(clamp(rawTypo.font_scale, 0.85, 1.35, defaultScale).toFixed(2)),
          line_height: Number(clamp(rawTypo.line_height, 1.3, 2.1, defaultLine).toFixed(2)),
          max_width_px: Math.round(clamp(rawTypo.max_width_px, 600, 1440, defaultWidth)),
        },
        color_scheme: validColorSchemes.includes(rawParsed.color_scheme as (typeof validColorSchemes)[number])
          ? rawParsed.color_scheme
          : profileId === 'low_energy_quick_read'
            ? 'calm_warm'
            : profileId === 'high_energy_deep_study'
              ? 'high_contrast'
              : 'standard',
        secondary_blocks: validSecondaryModes.includes(rawParsed.secondary_blocks as (typeof validSecondaryModes)[number])
          ? rawParsed.secondary_blocks
          : profileId === 'low_energy_quick_read'
            ? 'hidden'
            : profileId === 'high_energy_deep_study'
              ? 'expanded'
              : 'default',
        explanation_xai: {
          summary:
            typeof rawXai.summary === 'string' && rawXai.summary.trim().length > 0
              ? rawXai.summary.trim()
              : 'Անհատականացված ադապտիվ ռեժիմ',
          reasons:
            reasons.length > 0
              ? reasons
              : ['Ինտերֆեյսը հարմարեցվել է ըստ Ձեր ընթացիկ նպատակի և էներգիայի մակարդակի։'],
        },
      };

      const latencyMs = Date.now() - startTime;

      res.json({
        source: 'gemini',
        model: 'gemini-4-hydrogen',
        latencyMs,
        profile,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Անհայտ սխալ ԱԲ շերտում';
      res.status(502).json({
        error: `Gemini ԱԲ շերտի հարցումը ձախողվեց․ ${message}`,
        code: 'UPSTREAM_GEMINI_ERROR',
        latencyMs: Date.now() - startTime,
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AdaptivePedagogy server listening on http://localhost:${PORT}`);
  });
}

startServer();
