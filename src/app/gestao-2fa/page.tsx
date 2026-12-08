"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { DashboardLayout } from "@/components/dashboard-layout";
import { usePrivileges } from "@/lib/use-privileges";
import {
  ShieldCheck,
  KeyRound,
  Users,
  ScrollText,
  Plus,
  Trash2,
  Pencil,
  Eye,
  EyeOff,
  RefreshCw,
  Search,
  CheckCircle,
  AlertTriangle,
  Lock,
  X,
  Save,
} from "lucide-react";

interface ContaGoogle {
  id: number;
  apelido: string;
  email: string;
  secret_key: string;
  acesso_aberto: boolean;
  ativa: boolean;
  criado_em: string;
}

interface Colaborador2FA {
  id: number;
  nome: string;
  discord_user_id: string;
  criado_em: string;
}

interface Permissao2FA {
  id: number;
  conta_apelido: string;
  discord_user_id: string;
  nome_colaborador: string | null;
  criado_em: string;
}

interface LogAuditoria {
  id: number;
  discord_user_id: string;
  conta_apelido: string;
  status: string;
  data_hora: string;
}

type SubTab = "permissoes" | "contas" | "colaboradores" | "logs";

function formatApelido(raw: string): string {
  return raw.toLowerCase().replace(/\s+/g, "");
}

function formatDatePtBR(iso: string): string {
  try {
    return new Date(iso).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default function Gestao2FAPage() {
  const priv = usePrivileges();
  const supabase = useMemo(() => createClient(), []);

  const isAdmin = priv.isAdmin && priv.mode === "admin";

  const [tab, setTab] = useState<SubTab>("permissoes");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Dados
  const [contas, setContas] = useState<ContaGoogle[]>([]);
  const [colaboradores, setColaboradores] = useState<Colaborador2FA[]>([]);
  const [permissoes, setPermissoes] = useState<Permissao2FA[]>([]);
  const [logs, setLogs] = useState<LogAuditoria[]>([]);

  // Sub-aba 1: Delegar / Revogar
  const [selectedConta, setSelectedConta] = useState("");
  const [selectedColabId, setSelectedColabId] = useState("");
  const [searchPerm, setSearchPerm] = useState("");
  const [savingPerm, setSavingPerm] = useState(false);
  const [revokeConfirmId, setRevokeConfirmId] = useState<number | null>(null);

  // Sub-aba 2: Contas Google
  const [editingContaId, setEditingContaId] = useState<number | null>(null);
  const [contaApelido, setContaApelido] = useState("");
  const [contaEmail, setContaEmail] = useState("");
  const [contaSecret, setContaSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [contaAberto, setContaAberto] = useState(false);
  const [contaAtiva, setContaAtiva] = useState(true);
  const [savingConta, setSavingConta] = useState(false);
  const [syncingDiscord, setSyncingDiscord] = useState(false);

  // Sub-aba 3: Colaboradores
  const [editingColabId, setEditingColabId] = useState<number | null>(null);
  const [colabNome, setColabNome] = useState("");
  const [colabDiscordId, setColabDiscordId] = useState("");
  const [savingColab, setSavingColab] = useState(false);
  const [deleteColabConfirmId, setDeleteColabConfirmId] = useState<number | null>(null);

  const notifySuccess = (msg: string) => {
    setError(null);
    setSuccess(msg);
  };

  const notifyError = (msg: string) => {
    setSuccess(null);
    setError(msg);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, colRes, pRes, lRes] = await Promise.all([
        supabase.from("contas_google").select("*").order("apelido", { ascending: true }),
        supabase.from("colaboradores_2fa").select("*").order("nome", { ascending: true }),
        supabase.from("permissoes_2fa").select("*").order("criado_em", { ascending: false }),
        supabase
          .from("logs_auditoria")
          .select("*")
          .order("data_hora", { ascending: false })
          .limit(200),
      ]);

      if (cRes.error) throw cRes.error;
      if (colRes.error) throw colRes.error;
      if (pRes.error) throw pRes.error;
      if (lRes.error) throw lRes.error;

      setContas(cRes.data ?? []);
      setColaboradores(colRes.data ?? []);
      setPermissoes(pRes.data ?? []);
      setLogs(lRes.data ?? []);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : "Erro ao carregar dados de 2FA.");
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    if (!priv.loading && isAdmin) {
      loadAll();
    } else if (!priv.loading) {
      setLoading(false);
    }
  }, [priv.loading, isAdmin, loadAll]);

  const syncDiscordMenu = async (silent = false) => {
    setSyncingDiscord(true);
    try {
      const res = await fetch("/api/discord/sync-2fa", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        if (!silent) {
          notifyError(data.error || "Falha ao sincronizar menu do Discord.");
        }
        return false;
      }
      if (!silent) {
        notifySuccess(
          `Menu /2fa do Discord sincronizado com ${data.syncedCount ?? 0} conta(s) ativa(s).`
        );
      }
      return true;
    } catch (err) {
      if (!silent) {
        notifyError(err instanceof Error ? err.message : "Erro ao sincronizar Discord.");
      }
      return false;
    } finally {
      setSyncingDiscord(false);
    }
  };

  // --- Handlers: Permissões ---
  const handleLiberarAcesso = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConta || !selectedColabId) {
      notifyError("Selecione uma Conta Google e um Colaborador.");
      return;
    }
    const colab = colaboradores.find((c) => c.discord_user_id === selectedColabId);
    if (!colab) {
      notifyError("Colaborador não encontrado.");
      return;
    }
    setSavingPerm(true);
    try {
      const { error: insertErr } = await supabase.from("permissoes_2fa").insert({
        conta_apelido: selectedConta,
        discord_user_id: colab.discord_user_id,
        nome_colaborador: colab.nome,
      });
      if (insertErr) throw insertErr;
      notifySuccess(`Acesso à conta "${selectedConta}" liberado para ${colab.nome}.`);
      setSelectedConta("");
      setSelectedColabId("");
      await loadAll();
    } catch (err) {
      notifyError(err instanceof Error ? err.message : "Erro ao liberar acesso.");
    } finally {
      setSavingPerm(false);
    }
  };

  const handleRevogarAcesso = async (id: number) => {
    try {
      const { error: delErr } = await supabase.from("permissoes_2fa").delete().eq("id", id);
      if (delErr) throw delErr;
      setRevokeConfirmId(null);
      notifySuccess("Acesso revogado com sucesso.");
      await loadAll();
    } catch (err) {
      notifyError(err instanceof Error ? err.message : "Erro ao revogar acesso.");
    }
  };

  // --- Handlers: Contas Google ---
  const resetContaForm = () => {
    setEditingContaId(null);
    setContaApelido("");
    setContaEmail("");
    setContaSecret("");
    setShowSecret(false);
    setContaAberto(false);
    setContaAtiva(true);
  };

  const startEditConta = (c: ContaGoogle) => {
    setEditingContaId(c.id);
    setContaApelido(c.apelido);
    setContaEmail(c.email);
    setContaSecret(c.secret_key);
    setShowSecret(false);
    setContaAberto(c.acesso_aberto);
    setContaAtiva(c.ativa);
  };

  const handleSaveConta = async (e: React.FormEvent) => {
    e.preventDefault();
    const apelidoLimpo = formatApelido(contaApelido);
    if (!apelidoLimpo || !contaEmail.trim() || !contaSecret.trim()) {
      notifyError("Preencha apelido, e-mail e secret key.");
      return;
    }
    setSavingConta(true);
    try {
      if (editingContaId !== null) {
        const { error: updErr } = await supabase
          .from("contas_google")
          .update({
            apelido: apelidoLimpo,
            email: contaEmail.trim(),
            secret_key: contaSecret.trim(),
            acesso_aberto: contaAberto,
            ativa: contaAtiva,
          })
          .eq("id", editingContaId);
        if (updErr) throw updErr;
        notifySuccess(`Conta "${apelidoLimpo}" atualizada.`);
      } else {
        const { error: insErr } = await supabase.from("contas_google").insert({
          apelido: apelidoLimpo,
          email: contaEmail.trim(),
          secret_key: contaSecret.trim(),
          acesso_aberto: contaAberto,
          ativa: contaAtiva,
        });
        if (insErr) throw insErr;
        notifySuccess(`Conta "${apelidoLimpo}" cadastrada.`);
      }
      resetContaForm();
      await loadAll();
      await syncDiscordMenu(true);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : "Erro ao salvar conta.");
    } finally {
      setSavingConta(false);
    }
  };

  const handleToggleContaStatus = async (c: ContaGoogle) => {
    try {
      const { error: updErr } = await supabase
        .from("contas_google")
        .update({ ativa: !c.ativa })
        .eq("id", c.id);
      if (updErr) throw updErr;
      notifySuccess(`Conta "${c.apelido}" ${!c.ativa ? "ativada" : "desativada"}.`);
      await loadAll();
      await syncDiscordMenu(true);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : "Erro ao alterar status da conta.");
    }
  };

  // --- Handlers: Colaboradores ---
  const resetColabForm = () => {
    setEditingColabId(null);
    setColabNome("");
    setColabDiscordId("");
  };

  const startEditColab = (c: Colaborador2FA) => {
    setEditingColabId(c.id);
    setColabNome(c.nome);
    setColabDiscordId(c.discord_user_id);
  };

  const handleSaveColab = async (e: React.FormEvent) => {
    e.preventDefault();
    const nome = colabNome.trim();
    const discordId = colabDiscordId.replace(/\D/g, "");
    if (!nome || !discordId) {
      notifyError("Informe o nome e um Discord User ID numérico válido.");
      return;
    }
    setSavingColab(true);
    try {
      if (editingColabId !== null) {
        const { error: updErr } = await supabase
          .from("colaboradores_2fa")
          .update({ nome, discord_user_id: discordId })
          .eq("id", editingColabId);
        if (updErr) throw updErr;
        notifySuccess(`Colaborador "${nome}" atualizado.`);
      } else {
        const { error: insErr } = await supabase
          .from("colaboradores_2fa")
          .insert({ nome, discord_user_id: discordId });
        if (insErr) throw insErr;
        notifySuccess(`Colaborador "${nome}" cadastrado.`);
      }
      resetColabForm();
      await loadAll();
    } catch (err) {
      notifyError(err instanceof Error ? err.message : "Erro ao salvar colaborador.");
    } finally {
      setSavingColab(false);
    }
  };

  const handleDeleteColab = async (id: number) => {
    try {
      const { error: delErr } = await supabase.from("colaboradores_2fa").delete().eq("id", id);
      if (delErr) throw delErr;
      setDeleteColabConfirmId(null);
      notifySuccess("Colaborador removido.");
      await loadAll();
    } catch (err) {
      notifyError(err instanceof Error ? err.message : "Erro ao remover colaborador.");
    }
  };

  // --- Dados derivados ---
  const contasAtivas = useMemo(() => contas.filter((c) => c.ativa), [contas]);

  const colabByDiscordId = useMemo(() => {
    const map = new Map<string, Colaborador2FA>();
    for (const c of colaboradores) {
      map.set(c.discord_user_id, c);
    }
    return map;
  }, [colaboradores]);

  const filteredPermissoes = useMemo(() => {
    const q = searchPerm.trim().toLowerCase();
    if (!q) return permissoes;
    return permissoes.filter(
      (p) =>
        p.conta_apelido.toLowerCase().includes(q) ||
        (p.nome_colaborador ?? "").toLowerCase().includes(q) ||
        p.discord_user_id.toLowerCase().includes(q)
    );
  }, [permissoes, searchPerm]);

  if (priv.loading) {
    return (
      <DashboardLayout>
        <div className="p-8 text-sm" style={{ color: "var(--muted)" }}>
          Verificando permissões...
        </div>
      </DashboardLayout>
    );
  }

  if (!isAdmin) {
    return (
      <DashboardLayout>
        <div className="p-8 max-w-xl mx-auto mt-12 rounded-xl border text-center"
          style={{ background: "var(--surface)", borderColor: "var(--border)" }}>
          <Lock className="w-10 h-10 mx-auto mb-3" style={{ color: "var(--muted)" }} />
          <h1 className="text-lg font-semibold mb-1" style={{ color: "var(--foreground)" }}>
            Acesso Restrito
          </h1>
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            O módulo Gestão 2FA (Discord) é acessível apenas para administradores.
          </p>
        </div>
      </DashboardLayout>
    );
  }

  const tabs: Array<{ key: SubTab; label: string; icon: typeof ShieldCheck }> = [
    { key: "permissoes", label: "Delegar e Revogar Acessos", icon: ShieldCheck },
    { key: "contas", label: "Contas Google & Secret Keys", icon: KeyRound },
    { key: "colaboradores", label: "Colaboradores (IDs Discord)", icon: Users },
    { key: "logs", label: "Logs de Auditoria", icon: ScrollText },
  ];

  return (
    <DashboardLayout>
      <div className="p-6 max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2.5" style={{ color: "var(--foreground)" }}>
              <ShieldCheck className="w-6 h-6" style={{ color: "var(--primary)" }} />
              Gestão 2FA (Discord)
            </h1>
            <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>
              Controle de acesso às contas Google, colaboradores autorizados no Discord e auditoria de uso.
            </p>
          </div>
          <button
            type="button"
            onClick={() => syncDiscordMenu(false)}
            disabled={syncingDiscord}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-colors cursor-pointer disabled:opacity-50"
            style={{
              background: "var(--surface)",
              borderColor: "var(--border)",
              color: "var(--foreground)",
            }}
          >
            <RefreshCw className={`w-4 h-4 ${syncingDiscord ? "animate-spin" : ""}`} />
            {syncingDiscord ? "Sincronizando..." : "Sincronizar Menu Discord"}
          </button>
        </div>

        {/* Feedback banners */}
        {error && (
          <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg border text-sm bg-red-500/10 border-red-500/30 text-red-400">
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {error}
            </span>
            <button type="button" onClick={() => setError(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {success && (
          <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg border text-sm bg-emerald-500/10 border-emerald-500/30 text-emerald-400">
            <span className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 shrink-0" />
              {success}
            </span>
            <button type="button" onClick={() => setSuccess(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Sub-abas */}
        <div className="flex flex-wrap gap-2 border-b pb-3" style={{ borderColor: "var(--border)" }}>
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer"
                style={
                  active
                    ? {
                        background: "var(--nav-active-bg)",
                        color: "var(--foreground)",
                        border: "1px solid var(--nav-active-border)",
                      }
                    : {
                        color: "var(--muted)",
                        border: "1px solid transparent",
                      }
                }
              >
                <Icon className="w-4 h-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="py-12 text-center text-sm" style={{ color: "var(--muted)" }}>
            Carregando dados...
          </div>
        ) : (
          <>
            {/* 1. DELEGAR E REVOGAR ACESSOS */}
            {tab === "permissoes" && (
              <div className="space-y-6">
                <form
                  onSubmit={handleLiberarAcesso}
                  className="p-5 rounded-xl border grid grid-cols-1 md:grid-cols-3 gap-4 items-end"
                  style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                >
                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--muted)" }}>
                      Conta Google (ativas)
                    </label>
                    <select
                      value={selectedConta}
                      onChange={(e) => setSelectedConta(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border text-sm outline-none"
                      style={{
                        background: "var(--background)",
                        borderColor: "var(--border)",
                        color: "var(--foreground)",
                      }}
                    >
                      <option value="">Selecione uma conta...</option>
                      {contasAtivas.map((c) => (
                        <option key={c.id} value={c.apelido}>
                          {c.apelido} ({c.email})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--muted)" }}>
                      Colaborador (Discord)
                    </label>
                    <select
                      value={selectedColabId}
                      onChange={(e) => setSelectedColabId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border text-sm outline-none"
                      style={{
                        background: "var(--background)",
                        borderColor: "var(--border)",
                        color: "var(--foreground)",
                      }}
                    >
                      <option value="">Selecione um colaborador...</option>
                      {colaboradores.map((c) => (
                        <option key={c.id} value={c.discord_user_id}>
                          {c.nome} ({c.discord_user_id})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <button
                      type="submit"
                      disabled={savingPerm}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white cursor-pointer disabled:opacity-50"
                      style={{ background: "var(--primary)" }}
                    >
                      <Plus className="w-4 h-4" />
                      {savingPerm ? "Liberando..." : "Liberar Acesso"}
                    </button>
                  </div>
                </form>

                <div
                  className="rounded-xl border overflow-hidden"
                  style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                >
                  <div
                    className="p-4 border-b flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <h2 className="text-sm font-semibold" style={{ color: "var(--foreground)" }}>
                      Permissões Ativas ({filteredPermissoes.length})
                    </h2>
                    <div className="relative w-full sm:w-72">
                      <Search
                        className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
                        style={{ color: "var(--muted)" }}
                      />
                      <input
                        type="text"
                        value={searchPerm}
                        onChange={(e) => setSearchPerm(e.target.value)}
                        placeholder="Filtrar por conta, nome ou ID..."
                        className="w-full pl-9 pr-3 py-1.5 rounded-lg border text-sm outline-none"
                        style={{
                          background: "var(--background)",
                          borderColor: "var(--border)",
                          color: "var(--foreground)",
                        }}
                      />
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="border-b text-xs uppercase" style={{ borderColor: "var(--border)", color: "var(--muted)" }}>
                          <th className="px-4 py-3">Conta</th>
                          <th className="px-4 py-3">Colaborador</th>
                          <th className="px-4 py-3">ID do Discord</th>
                          <th className="px-4 py-3">Data</th>
                          <th className="px-4 py-3 text-right">Ação</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredPermissoes.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-4 py-8 text-center" style={{ color: "var(--muted)" }}>
                              Nenhuma permissão encontrada.
                            </td>
                          </tr>
                        ) : (
                          filteredPermissoes.map((p) => (
                            <tr key={p.id} className="border-b last:border-b-0" style={{ borderColor: "var(--border)" }}>
                              <td className="px-4 py-3 font-medium" style={{ color: "var(--foreground)" }}>
                                {p.conta_apelido}
                              </td>
                              <td className="px-4 py-3" style={{ color: "var(--foreground)" }}>
                                {p.nome_colaborador || colabByDiscordId.get(p.discord_user_id)?.nome || "—"}
                              </td>
                              <td className="px-4 py-3 font-mono text-xs" style={{ color: "var(--muted)" }}>
                                {p.discord_user_id}
                              </td>
                              <td className="px-4 py-3 text-xs" style={{ color: "var(--muted)" }}>
                                {formatDatePtBR(p.criado_em)}
                              </td>
                              <td className="px-4 py-3 text-right">
                                {revokeConfirmId === p.id ? (
                                  <div className="inline-flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => handleRevogarAcesso(p.id)}
                                      className="px-2.5 py-1 rounded text-xs font-medium bg-red-600 text-white cursor-pointer"
                                    >
                                      Confirmar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setRevokeConfirmId(null)}
                                      className="px-2.5 py-1 rounded text-xs border cursor-pointer"
                                      style={{ borderColor: "var(--border)", color: "var(--muted)" }}
                                    >
                                      Cancelar
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setRevokeConfirmId(p.id)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-red-400 hover:bg-red-500/10 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Revogar
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* 2. CONTAS GOOGLE & SECRET KEYS */}
            {tab === "contas" && (
              <div className="space-y-6">
                <form
                  onSubmit={handleSaveConta}
                  className="p-5 rounded-xl border space-y-4"
                  style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold" style={{ color: "var(--foreground)" }}>
                      {editingContaId !== null ? "Editar Conta Google" : "Nova Conta Google"}
                    </h2>
                    {editingContaId !== null && (
                      <button
                        type="button"
                        onClick={resetContaForm}
                        className="text-xs underline cursor-pointer"
                        style={{ color: "var(--muted)" }}
                      >
                        Cancelar edição
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--muted)" }}>
                        Apelido (lowercase, sem espaços)
                      </label>
                      <input
                        type="text"
                        value={contaApelido}
                        onChange={(e) => setContaApelido(formatApelido(e.target.value))}
                        placeholder="ex: google_ads_principal"
                        className="w-full px-3 py-2 rounded-lg border text-sm outline-none"
                        style={{
                          background: "var(--background)",
                          borderColor: "var(--border)",
                          color: "var(--foreground)",
                        }}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--muted)" }}>
                        E-mail
                      </label>
                      <input
                        type="email"
                        value={contaEmail}
                        onChange={(e) => setContaEmail(e.target.value)}
                        placeholder="conta@empresa.com"
                        className="w-full px-3 py-2 rounded-lg border text-sm outline-none"
                        style={{
                          background: "var(--background)",
                          borderColor: "var(--border)",
                          color: "var(--foreground)",
                        }}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--muted)" }}>
                        Secret Key (TOTP)
                      </label>
                      <div className="relative">
                        <input
                          type={showSecret ? "text" : "password"}
                          value={contaSecret}
                          onChange={(e) => setContaSecret(e.target.value)}
                          placeholder="••••••••••••"
                          className="w-full pl-3 pr-10 py-2 rounded-lg border text-sm outline-none"
                          style={{
                            background: "var(--background)",
                            borderColor: "var(--border)",
                            color: "var(--foreground)",
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => setShowSecret((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                          style={{ color: "var(--muted)" }}
                          title={showSecret ? "Ocultar" : "Exibir"}
                        >
                          {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                    <div className="flex flex-wrap items-center gap-6">
                      <label className="inline-flex items-center gap-2 text-sm cursor-pointer" style={{ color: "var(--foreground)" }}>
                        <input
                          type="checkbox"
                          checked={contaAberto}
                          onChange={(e) => setContaAberto(e.target.checked)}
                          className="rounded"
                        />
                        Acesso Aberto (qualquer colaborador)
                      </label>

                      <label className="inline-flex items-center gap-2 text-sm cursor-pointer" style={{ color: "var(--foreground)" }}>
                        <input
                          type="checkbox"
                          checked={contaAtiva}
                          onChange={(e) => setContaAtiva(e.target.checked)}
                          className="rounded"
                        />
                        Conta Ativa
                      </label>
                    </div>

                    <button
                      type="submit"
                      disabled={savingConta}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white cursor-pointer disabled:opacity-50"
                      style={{ background: "var(--primary)" }}
                    >
                      <Save className="w-4 h-4" />
                      {savingConta ? "Salvando..." : editingContaId !== null ? "Atualizar Conta" : "Cadastrar Conta"}
                    </button>
                  </div>
                </form>

                <div
                  className="rounded-xl border overflow-hidden"
                  style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                >
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="border-b text-xs uppercase" style={{ borderColor: "var(--border)", color: "var(--muted)" }}>
                          <th className="px-4 py-3">Apelido</th>
                          <th className="px-4 py-3">E-mail</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3">Acesso</th>
                          <th className="px-4 py-3 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody>
                        {contas.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-4 py-8 text-center" style={{ color: "var(--muted)" }}>
                              Nenhuma conta cadastrada.
                            </td>
                          </tr>
                        ) : (
                          contas.map((c) => (
                            <tr key={c.id} className="border-b last:border-b-0" style={{ borderColor: "var(--border)" }}>
                              <td className="px-4 py-3 font-medium" style={{ color: "var(--foreground)" }}>
                                {c.apelido}
                              </td>
                              <td className="px-4 py-3" style={{ color: "var(--muted)" }}>
                                {c.email}
                              </td>
                              <td className="px-4 py-3">
                                <button
                                  type="button"
                                  onClick={() => handleToggleContaStatus(c)}
                                  className={`px-2.5 py-0.5 rounded-full text-xs font-medium cursor-pointer ${
                                    c.ativa
                                      ? "bg-emerald-500/15 text-emerald-400"
                                      : "bg-zinc-500/15 text-zinc-400"
                                  }`}
                                >
                                  {c.ativa ? "Ativa" : "Inativa"}
                                </button>
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                                    c.acesso_aberto
                                      ? "bg-blue-500/15 text-blue-400"
                                      : "bg-amber-500/15 text-amber-400"
                                  }`}
                                >
                                  {c.acesso_aberto ? "Aberta" : "Restrita"}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => startEditConta(c)}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium hover:bg-white/5 cursor-pointer"
                                  style={{ color: "var(--foreground)" }}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  Editar
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* 3. COLABORADORES (IDS DISCORD) */}
            {tab === "colaboradores" && (
              <div className="space-y-6">
                <form
                  onSubmit={handleSaveColab}
                  className="p-5 rounded-xl border grid grid-cols-1 md:grid-cols-3 gap-4 items-end"
                  style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                >
                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--muted)" }}>
                      Nome do Colaborador
                    </label>
                    <input
                      type="text"
                      value={colabNome}
                      onChange={(e) => setColabNome(e.target.value)}
                      placeholder="Ex: João Silva"
                      className="w-full px-3 py-2 rounded-lg border text-sm outline-none"
                      style={{
                        background: "var(--background)",
                        borderColor: "var(--border)",
                        color: "var(--foreground)",
                      }}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--muted)" }}>
                      Discord User ID (numérico)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={colabDiscordId}
                      onChange={(e) => setColabDiscordId(e.target.value.replace(/\D/g, ""))}
                      placeholder="Ex: 123456789012345678"
                      className="w-full px-3 py-2 rounded-lg border text-sm font-mono outline-none"
                      style={{
                        background: "var(--background)",
                        borderColor: "var(--border)",
                        color: "var(--foreground)",
                      }}
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={savingColab}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white cursor-pointer disabled:opacity-50"
                      style={{ background: "var(--primary)" }}
                    >
                      <Save className="w-4 h-4" />
                      {savingColab
                        ? "Salvando..."
                        : editingColabId !== null
                          ? "Atualizar"
                          : "Cadastrar"}
                    </button>
                    {editingColabId !== null && (
                      <button
                        type="button"
                        onClick={resetColabForm}
                        className="px-3 py-2 rounded-lg border text-sm cursor-pointer"
                        style={{ borderColor: "var(--border)", color: "var(--muted)" }}
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </form>

                <div
                  className="rounded-xl border overflow-hidden"
                  style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                >
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="border-b text-xs uppercase" style={{ borderColor: "var(--border)", color: "var(--muted)" }}>
                          <th className="px-4 py-3">Nome</th>
                          <th className="px-4 py-3">Discord User ID</th>
                          <th className="px-4 py-3">Cadastrado em</th>
                          <th className="px-4 py-3 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody>
                        {colaboradores.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-4 py-8 text-center" style={{ color: "var(--muted)" }}>
                              Nenhum colaborador cadastrado.
                            </td>
                          </tr>
                        ) : (
                          colaboradores.map((c) => (
                            <tr key={c.id} className="border-b last:border-b-0" style={{ borderColor: "var(--border)" }}>
                              <td className="px-4 py-3 font-medium" style={{ color: "var(--foreground)" }}>
                                {c.nome}
                              </td>
                              <td className="px-4 py-3 font-mono text-xs" style={{ color: "var(--muted)" }}>
                                {c.discord_user_id}
                              </td>
                              <td className="px-4 py-3 text-xs" style={{ color: "var(--muted)" }}>
                                {formatDatePtBR(c.criado_em)}
                              </td>
                              <td className="px-4 py-3 text-right space-x-2">
                                <button
                                  type="button"
                                  onClick={() => startEditColab(c)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium hover:bg-white/5 cursor-pointer"
                                  style={{ color: "var(--foreground)" }}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  Editar
                                </button>
                                {deleteColabConfirmId === c.id ? (
                                  <span className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteColab(c.id)}
                                      className="px-2.5 py-1 rounded text-xs font-medium bg-red-600 text-white cursor-pointer"
                                    >
                                      Confirmar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setDeleteColabConfirmId(null)}
                                      className="px-2 py-1 rounded text-xs border cursor-pointer"
                                      style={{ borderColor: "var(--border)", color: "var(--muted)" }}
                                    >
                                      Cancelar
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteColabConfirmId(c.id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-red-400 hover:bg-red-500/10 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Excluir
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* 4. LOGS DE AUDITORIA */}
            {tab === "logs" && (
              <div
                className="rounded-xl border overflow-hidden"
                style={{ background: "var(--surface)", borderColor: "var(--border)" }}
              >
                <div className="p-4 border-b flex items-center justify-between" style={{ borderColor: "var(--border)" }}>
                  <h2 className="text-sm font-semibold" style={{ color: "var(--foreground)" }}>
                    Logs de Auditoria (últimos 200 registros)
                  </h2>
                  <button
                    type="button"
                    onClick={loadAll}
                    className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border cursor-pointer"
                    style={{ borderColor: "var(--border)", color: "var(--muted)" }}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Atualizar
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead>
                      <tr className="border-b text-xs uppercase" style={{ borderColor: "var(--border)", color: "var(--muted)" }}>
                        <th className="px-4 py-3">Colaborador / ID Discord</th>
                        <th className="px-4 py-3">Conta Solicitada</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Data / Hora</th>
                      </tr>
                    </thead>
                    <tbody>
                      {logs.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-8 text-center" style={{ color: "var(--muted)" }}>
                            Nenhum log registrado.
                          </td>
                        </tr>
                      ) : (
                        logs.map((l) => {
                          const colab = colabByDiscordId.get(l.discord_user_id);
                          const permitido = l.status.toUpperCase() === "PERMITIDO";
                          return (
                            <tr key={l.id} className="border-b last:border-b-0" style={{ borderColor: "var(--border)" }}>
                              <td className="px-4 py-3">
                                <div className="font-medium" style={{ color: "var(--foreground)" }}>
                                  {colab ? colab.nome : "Desconhecido"}
                                </div>
                                <div className="font-mono text-xs" style={{ color: "var(--muted)" }}>
                                  {l.discord_user_id}
                                </div>
                              </td>
                              <td className="px-4 py-3 font-medium" style={{ color: "var(--foreground)" }}>
                                {l.conta_apelido}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                    permitido
                                      ? "bg-emerald-500/15 text-emerald-400"
                                      : "bg-red-500/15 text-red-400"
                                  }`}
                                >
                                  {l.status}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-xs" style={{ color: "var(--muted)" }}>
                                {formatDatePtBR(l.data_hora)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
