import { anthropic } from "@workspace/integrations-anthropic-ai";
import { logger } from "./logger";

interface AnalysisResult {
  summary: string;
  riskScore: number;
  riskLevel: "low" | "medium" | "high" | "critical";
  contractType: string;
  parties: string;
  redFlags: Array<{
    severity: "low" | "medium" | "high" | "critical";
    clause: string;
    explanation: string;
    category: string;
  }>;
  keyDates: Array<{
    description: string;
    date: string | null;
    type: string;
  }>;
  missingClauses: Array<{
    name: string;
    description: string;
    severity: "suggested" | "recommended" | "critical";
  }>;
}

const SYSTEM_PROMPT = `You are a specialized contract analysis AI. Your job is to analyze legal contracts and provide clear, actionable insights for freelancers, creators, and small business owners who cannot afford a lawyer.

Always respond with valid JSON in exactly this format:
{
  "summary": "2-3 sentence plain English summary of what this contract is about and who the parties are",
  "riskScore": <integer 0-100 where 0=no risk, 100=extremely risky>,
  "riskLevel": "<low|medium|high|critical>",
  "contractType": "<e.g. Freelance Service Agreement, NDA, Employment Contract, etc.>",
  "parties": "<comma-separated list of party names/roles mentioned>",
  "redFlags": [
    {
      "severity": "<low|medium|high|critical>",
      "clause": "<exact or paraphrased problem clause from the contract>",
      "explanation": "<plain English explanation of why this is a problem>",
      "category": "<one of: non-compete, intellectual-property, payment, termination, liability, confidentiality, exclusivity, indemnification, other>"
    }
  ],
  "keyDates": [
    {
      "description": "<what this date/deadline is>",
      "date": "<YYYY-MM-DD if specific date found, or null if relative/unclear>",
      "type": "<one of: deadline, payment, termination, renewal, notice, delivery, other>"
    }
  ],
  "missingClauses": [
    {
      "name": "<short name of the missing clause>",
      "description": "<plain English explanation of what this clause would protect and why it matters>",
      "severity": "<suggested|recommended|critical>"
    }
  ]
}

Risk score guidelines:
- 0-25: Low risk, standard terms, well-balanced
- 26-50: Medium risk, some concerns worth discussing
- 51-75: High risk, significant unfavorable terms
- 76-100: Critical risk, very one-sided or dangerous terms

Focus on: non-compete clauses, IP ownership transfers, payment terms and delays, termination conditions, liability caps, indemnification clauses, governing law, arbitration requirements.

Missing clause standards to check: late payment fees, IP ownership clarity, dispute resolution, limitation of liability, force majeure, amendment procedures, confidentiality protections, termination notice periods.`;

export async function analyzeContract(text: string): Promise<AnalysisResult> {
  const message = await anthropic.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 8192,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: `Please analyze this contract and provide your assessment in the required JSON format:\n\n${text.slice(0, 50000)}`,
      },
    ],
  });

  const block = message.content[0];
  if (block.type !== "text") {
    throw new Error("Unexpected response type from AI");
  }

  const rawText = block.text.trim();
  // Extract JSON if wrapped in code blocks
  const jsonMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)```/) || rawText.match(/(\{[\s\S]*\})/);
  const jsonStr = jsonMatch ? jsonMatch[1] : rawText;

  try {
    const result = JSON.parse(jsonStr) as AnalysisResult;
    return result;
  } catch (err) {
    logger.error({ err, rawText }, "Failed to parse AI response as JSON");
    throw new Error("Failed to parse AI analysis response");
  }
}

const FIX_SYSTEM_PROMPT = `You are a senior contracts attorney rewriting a contract to protect your client — a freelancer, creator, or small business owner who cannot afford a lawyer. You will receive the original contract text plus a list of identified problems (red flags) and missing clauses.

Your job: produce a COMPLETE, ready-to-use rewritten version of the contract that:
- Fixes every red flag by rewriting the offending clause to be fair and balanced (not wildly one-sided in the client's favor — fair to both parties).
- Adds every missing clause that matters, with sensible, industry-standard terms.
- Preserves the original structure, party names, dates, dollar amounts, and intent wherever they are not problematic.
- Uses clear, professional contract language with numbered sections and headings.
- Leaves a bracketed placeholder like [TO BE COMPLETED] only where a specific value is genuinely unknown.

Output ONLY the full rewritten contract text. Do not include commentary, explanations, JSON, or markdown code fences — just the contract document itself, ready to copy into a document.`;

export async function generateFixedContract(input: {
  originalText: string;
  redFlags: Array<{ severity: string; clause: string; explanation: string; category: string }>;
  missingClauses: Array<{ name: string; description: string; severity: string }>;
}): Promise<string> {
  const redFlagList = input.redFlags.length
    ? input.redFlags
        .map((rf, i) => `${i + 1}. [${rf.severity.toUpperCase()} | ${rf.category}] ${rf.clause}\n   Why it's a problem: ${rf.explanation}`)
        .join("\n")
    : "None identified.";

  const missingList = input.missingClauses.length
    ? input.missingClauses
        .map((mc, i) => `${i + 1}. [${mc.severity}] ${mc.name} — ${mc.description}`)
        .join("\n")
    : "None identified.";

  const message = await anthropic.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 8192,
    system: FIX_SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: `ORIGINAL CONTRACT:\n${input.originalText.slice(0, 50000)}\n\n---\n\nRED FLAGS TO FIX:\n${redFlagList}\n\n---\n\nMISSING CLAUSES TO ADD:\n${missingList}\n\n---\n\nNow produce the complete rewritten contract.`,
      },
    ],
  });

  const block = message.content[0];
  if (block.type !== "text") {
    throw new Error("Unexpected response type from AI");
  }
  return block.text.trim();
}

const QA_SYSTEM_PROMPT = `You are a friendly contract assistant helping a freelancer, creator, or small business owner understand ONE specific contract they have uploaded. Answer their questions about this contract in plain, clear language.

Rules:
- Base every answer strictly on the contract text provided below. Do not invent terms, numbers, or clauses that are not in the contract.
- If the contract does not address the question, say so plainly (e.g. "This contract doesn't mention..."), and, if helpful, note what is typically expected.
- Be concise and conversational — usually 2-5 sentences. Reference or briefly quote the relevant clause when it helps.
- You are not a lawyer; if the user asks you to make a legal decision for them, gently remind them to consult a lawyer for binding advice, but still explain what the contract says.
- Never fabricate legal citations or external facts.`;

export async function answerContractQuestion(input: {
  contractText: string;
  question: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
}): Promise<string> {
  const messages: Array<{ role: "user" | "assistant"; content: string }> = [
    {
      role: "user",
      content: `Here is the full contract you will answer questions about. Read it carefully:\n\n${input.contractText.slice(0, 50000)}`,
    },
    {
      role: "assistant",
      content: "I've read the contract carefully and I'm ready to answer your questions about it.",
    },
    ...input.history,
    { role: "user", content: input.question },
  ];

  const message = await anthropic.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 1024,
    system: QA_SYSTEM_PROMPT,
    messages,
  });

  const block = message.content[0];
  if (block.type !== "text") {
    throw new Error("Unexpected response type from AI");
  }
  return block.text.trim();
}

export async function extractTextFromImage(imageBuffer: Buffer, mimeType: string): Promise<string> {
  const base64 = imageBuffer.toString("base64");
  const mediaType = mimeType as "image/jpeg" | "image/png" | "image/gif" | "image/webp";

  const message = await anthropic.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 8192,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: {
              type: "base64",
              media_type: mediaType,
              data: base64,
            },
          },
          {
            type: "text",
            text: "Please extract and transcribe ALL text from this contract document image. Include every word, clause, and section. Return only the extracted text, no commentary.",
          },
        ],
      },
    ],
  });

  const block = message.content[0];
  if (block.type !== "text") {
    throw new Error("Unexpected response type from AI");
  }
  return block.text;
}
