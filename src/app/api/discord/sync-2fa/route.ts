import { NextResponse } from "next/server";
import { getCallerWithSession, unauthorized, forbidden } from "@/lib/api-auth";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const caller = await getCallerWithSession(request);
  if (!caller) return unauthorized();
  if (!caller.isAdmin) return forbidden("Apenas administradores podem sincronizar o Discord.");

  const appId = process.env.DISCORD_APP_ID;
  const botToken = process.env.DISCORD_BOT_TOKEN;

  if (!appId || !botToken) {
    return NextResponse.json(
      {
        error:
          "Variáveis de ambiente DISCORD_APP_ID e/ou DISCORD_BOT_TOKEN não configuradas no servidor.",
        missingEnv: true,
      },
      { status: 400 }
    );
  }

  try {
    const supabase = await createClient();
    const { data: contas, error: dbError } = await supabase
      .from("contas_google")
      .select("apelido, email")
      .eq("ativa", true)
      .order("apelido", { ascending: true });

    if (dbError) {
      return NextResponse.json(
        { error: `Erro ao consultar contas_google: ${dbError.message}` },
        { status: 500 }
      );
    }

    // Discord limita choices de um comando slash a no máximo 25 itens
    const choices = (contas ?? []).slice(0, 25).map((c) => ({
      name: `${c.apelido} (${c.email})`.slice(0, 100),
      value: c.apelido,
    }));

    const commandsUrl = `https://discord.com/api/v10/applications/${appId}/commands`;
    const headers = {
      Authorization: `Bot ${botToken}`,
      "Content-Type": "application/json",
    };

    // Busca comandos globais existentes para localizar o /2fa
    const listRes = await fetch(commandsUrl, { method: "GET", headers });
    if (!listRes.ok) {
      const errText = await listRes.text();
      return NextResponse.json(
        { error: `Falha ao listar comandos no Discord (${listRes.status}): ${errText}` },
        { status: 502 }
      );
    }

    const existingCommands: Array<{
      id: string;
      name: string;
      description?: string;
      options?: Array<{
        name: string;
        description?: string;
        type: number;
        required?: boolean;
        choices?: Array<{ name: string; value: string }>;
      }>;
    }> = await listRes.json();

    const cmd2fa = existingCommands.find((cmd) => cmd.name === "2fa");

    if (cmd2fa) {
      const updatedOptions =
        cmd2fa.options && cmd2fa.options.length > 0
          ? cmd2fa.options.map((opt, idx) =>
              idx === 0 ? { ...opt, choices } : opt
            )
          : [
              {
                name: "conta",
                description: "Conta Google para gerar o código 2FA",
                type: 3, // STRING
                required: true,
                choices,
              },
            ];

      const patchRes = await fetch(`${commandsUrl}/${cmd2fa.id}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ options: updatedOptions }),
      });

      if (!patchRes.ok) {
        const errText = await patchRes.text();
        return NextResponse.json(
          { error: `Falha ao atualizar comando /2fa (${patchRes.status}): ${errText}` },
          { status: 502 }
        );
      }
    } else {
      const createRes = await fetch(commandsUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: "2fa",
          description: "Gera código 2FA de uma conta Google autorizada",
          type: 1,
          options: [
            {
              name: "conta",
              description: "Conta Google para gerar o código 2FA",
              type: 3,
              required: true,
              choices,
            },
          ],
        }),
      });

      if (!createRes.ok) {
        const errText = await createRes.text();
        return NextResponse.json(
          { error: `Falha ao criar comando /2fa (${createRes.status}): ${errText}` },
          { status: 502 }
        );
      }
    }

    return NextResponse.json({
      ok: true,
      syncedCount: choices.length,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro interno ao sincronizar Discord" },
      { status: 500 }
    );
  }
}
