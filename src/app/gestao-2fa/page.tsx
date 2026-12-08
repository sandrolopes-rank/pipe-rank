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
  UserPlus,
  Check,
} from "lucide-react";

interface ContaGoogle {
  id: number;
  apelido: string;
  email: string;
  secret_key: string;
  acesso_aberto: boolean;
  ativa: boolean;
  clientes?: string[] | null;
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

function formatDateShort(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("pt-BR");
  } catch {
    return iso;
  }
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

  const canAccess = priv.canOpen("gestao-2fa");

  const [tab, setTab] = useState<SubTab>("permissoes");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Dados
  const [contas, setContas] = useState<ContaGoogle[]>([]);
  const [colaboradores, setColaboradores] = useState<Colaborador2FA[]>([]);
  const [permissoes, setPermissoes] = useState<Permissao2FA[]>([]);
  const [logs, setLogs] = useState<LogAuditoria[]>([]);

  // Busca na aba Acessos
  const [searchPerm, setSearchPerm] = useState("");
  const [revokeConfirmApelido, setRevokeConfirmApelido] = useState<string | null>(null);

  // Modal: Liberar Acessos em Lote
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [selectedConta, setSelectedConta] = useState("");
  const [selectedColabIds, setSelectedColabIds] = useState<string[]>([]);
  const [savingPerm, setSavingPerm] = useState(false);

  // Modal: Editar Acessos de uma Conta
  const [modalConta, setModalConta] = useState<ContaGoogle | null>(null);
  const [modalSelectedIds, setModalSelectedIds] = useState<string[]>([]);
  const [savingModal, setSavingModal] = useState(false);

  // Modal: Conta Google (Criar/Editar)
  const [showContaModal, setShowContaModal] = useState(false);
  const [editingContaId, setEditingContaId] = useState<number | null>(null);
  const [contaApelido, setContaApelido] = useState("");
  const [contaEmail, setContaEmail] = useState("");
  const [contaSecret, setContaSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [contaAberto, setContaAberto] = useState(false);
  const [contaAtiva, setContaAtiva] = useState(true);
  const [contaClientes, setContaClientes] = useState<string[]>([]);
  const [novoClienteInput, setNovoClienteInput] = useState("");
  const [savingConta, setSavingConta] = useState(false);
  const [syncingDiscord, setSyncingDiscord] = useState(false);

  // Modal: Colaborador (Criar/Editar)
  const [showColabModal, setShowColabModal] = useState(false);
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
    if (!priv.loading && canAccess) {
      loadAll();
    } else if (!priv.loading) {
      setLoading(false);
    }
  }, [priv.loading, canAccess, loadAll]);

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

  // --- Handlers: Permissões (em lote + modal por conta) ---
  const toggleColabSelection = (discordId: string) => {
    setSelectedColabIds((prev) =>
      prev.includes(discordId) ? prev.filter((id) => id !== discordId) : [...prev, discordId]
    );
  };

  const openBatchModal = () => {
    setSelectedConta("");
    setSelectedColabIds([]);
    setShowBatchModal(true);
  };

  const handleLiberarAcesso = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConta || selectedColabIds.length === 0) {
      notifyError("Selecione uma Conta Google e pelo menos um Colaborador.");
      return;
    }
    const existingIds = new Set(
      permissoes.filter((p) => p.conta_apelido === selectedConta).map((p) => p.discord_user_id)
    );
    const toInsert = selectedColabIds
      .filter((id) => !existingIds.has(id))
      .map((id) => {
        const colab = colaboradores.find((c) => c.discord_user_id === id);
        return {
          conta_apelido: selectedConta,
          discord_user_id: id,
          nome_colaborador: colab?.nome ?? null,
        };
      });

    if (toInsert.length === 0) {
      notifyError("Todos os colaboradores selecionados já possuem acesso a esta conta.");
      return;
    }

    setSavingPerm(true);
    try {
      const { error: insertErr } = await supabase.from("permissoes_2fa").insert(toInsert);
      if (insertErr) throw insertErr;
      notifySuccess(
        `Acesso à conta "${selectedConta}" liberado para ${toInsert.length} colaborador(es).`
      );
      setShowBatchModal(false);
      await loadAll();
    } catch (err) {
      notifyError(err instanceof Error ? err.message : "Erro ao liberar acesso.");
    } finally {
      setSavingPerm(false);
    }
  };

  const handleRevogarConta = async (apelido: string) => {
    try {
      const { error: delErr } = await supabase
        .from("permissoes_2fa")
        .delete()
        .eq("conta_apelido", apelido);
      if (delErr) throw delErr;
      setRevokeConfirmApelido(null);
      notifySuccess(`Todos os acessos à conta "${apelido}" foram revogados.`);
      await loadAll();
    } catch (err) {
      notifyError(err instanceof Error ? err.message : "Erro ao revogar acessos.");
    }
  };

  const openEditModal = (conta: ContaGoogle) => {
    const currentIds = permissoes
      .filter((p) => p.conta_apelido === conta.apelido)
      .map((p) => p.discord_user_id);
    setModalConta(conta);
    setModalSelectedIds(currentIds);
  };

  const toggleModalColab = (discordId: string) => {
    setModalSelectedIds((prev) =>
      prev.includes(discordId) ? prev.filter((id) => id !== discordId) : [...prev, discordId]
    );
  };

  const handleSaveModal = async () => {
    if (!modalConta) return;
    setSavingModal(true);
    try {
      const currentPerms = permissoes.filter((p) => p.conta_apelido === modalConta.apelido);
      const currentSet = new Set(currentPerms.map((p) => p.discord_user_id));
      const nextSet = new Set(modalSelectedIds);

      const toAdd = modalSelectedIds
        .filter((id) => !currentSet.has(id))
        .map((id) => {
          const colab = colaboradores.find((c) => c.discord_user_id === id);
          return {
            conta_apelido: modalConta.apelido,
            discord_user_id: id,
            nome_colaborador: colab?.nome ?? null,
          };
        });

      const toRemoveIds = currentPerms
        .filter((p) => !nextSet.has(p.discord_user_id))
        .map((p) => p.id);

      if (toAdd.length > 0) {
        const { error: insErr } = await supabase.from("permissoes_2fa").insert(toAdd);
        if (insErr) throw insErr;
      }

      if (toRemoveIds.length > 0) {
        const { error: delErr } = await supabase
          .from("permissoes_2fa")
          .delete()
          .in("id", toRemoveIds);
        if (delErr) throw delErr;
      }

      notifySuccess(`Acessos da conta "${modalConta.apelido}" atualizados.`);
      setModalConta(null);
      await loadAll();
    } catch (err) {
      notifyError(err instanceof Error ? err.message : "Erro ao atualizar acessos.");
    } finally {
      setSavingModal(false);
    }
  };

  // --- Handlers: Contas Google ---
  const openNewContaModal = () => {
    setEditingContaId(null);
    setContaApelido("");
    setContaEmail("");
    setContaSecret("");
    setShowSecret(false);
    setContaAberto(false);
    setContaAtiva(true);
    setContaClientes([]);
    setNovoClienteInput("");
    setShowContaModal(true);
  };

  const startEditConta = (c: ContaGoogle) => {
    setEditingContaId(c.id);
    setContaApelido(c.apelido);
    setContaEmail(c.email);
    setContaSecret(c.secret_key);
    setShowSecret(false);
    setContaAberto(c.acesso_aberto);
    setContaAtiva(c.ativa);
    setContaClientes(Array.isArray(c.clientes) ? c.clientes : []);
    setNovoClienteInput("");
    setShowContaModal(true);
  };

  const handleAddCliente = () => {
    const parts = novoClienteInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setContaClientes((prev) => {
      const set = new Set(prev);
      for (const p of parts) set.add(p);
      return Array.from(set);
    });
    setNovoClienteInput("");
  };

  const handleRemoveCliente = (nome: string) => {
    setContaClientes((prev) => prev.filter((c) => c !== nome));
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
            clientes: contaClientes,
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
          clientes: contaClientes,
        });
        if (insErr) throw insErr;
        notifySuccess(`Conta "${apelidoLimpo}" cadastrada.`);
      }
      setShowContaModal(false);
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
  const openNewColabModal = () => {
    setEditingColabId(null);
    setColabNome("");
    setColabDiscordId("");
    setShowColabModal(true);
  };

  const startEditColab = (c: Colaborador2FA) => {
    setEditingColabId(c.id);
    setColabNome(c.nome);
    setColabDiscordId(c.discord_user_id);
    setShowColabModal(true);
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
      setShowColabModal(false);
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

  const permsByConta = useMemo(() => {
    const map = new Map<string, Permissao2FA[]>();
    for (const p of permissoes) {
      const list = map.get(p.conta_apelido) ?? [];
      list.push(p);
      map.set(p.conta_apelido, list);
    }
    return map;
  }, [permissoes]);

  const filteredContasPerm = useMemo(() => {
    const q = searchPerm.trim().toLowerCase();
    if (!q) return contas;
    return contas.filter((c) => {
      if (c.apelido.toLowerCase().includes(q) || c.email.toLowerCase().includes(q)) {
        return true;
      }
      const list = permsByConta.get(c.apelido) ?? [];
      return list.some(
        (p) =>
          (p.nome_colaborador ?? "").toLowerCase().includes(q) ||
          p.discord_user_id.toLowerCase().includes(q)
      );
    });
  }, [contas, permsByConta, searchPerm]);

  if (priv.loading) {
    return (
      <DashboardLayout userEmail={priv.email}>
        <div className="min-h-[60vh] flex items-center justify-center">
          <div className="text-sm" style={{ color: "var(--muted)" }}>
            Carregando...
          </div>
        </div>
      </DashboardLayout>
    );
  }

  if (!canAccess) {
    return (
      <DashboardLayout userEmail={priv.email}>
        <div
          className="p-8 max-w-xl mx-auto mt-12 rounded-xl text-center"
          style={{
            background: `linear-gradient(135deg, var(--card-bg), var(--background))`,
            border: "1px solid var(--card-border)",
          }}
        >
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
    { key: "permissoes", label: "Acessos", icon: ShieldCheck },
    { key: "contas", label: "Contas Google", icon: KeyRound },
    { key: "colaboradores", label: "Colaboradores", icon: Users },
    { key: "logs", label: "Auditoria", icon: ScrollText },
  ];

  return (
    <DashboardLayout userEmail={priv.email}>
      {/* Header idêntico ao padrão Gerenciamento de Usuários */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center"
            style={{
              background: `linear-gradient(135deg, color-mix(in srgb, var(--accent) 20%, transparent), color-mix(in srgb, var(--accent) 10%, transparent))`,
              border: `1px solid color-mix(in srgb, var(--accent) 25%, transparent)`,
            }}
          >
            <ShieldCheck size={18} style={{ color: "var(--accent-text)" }} />
          </div>
          <div>
            <h1 className="text-lg font-bold" style={{ color: "var(--foreground)" }}>
              Gestão 2FA (Discord)
            </h1>
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              Acesso restrito ao administrador
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Segmented Pill Tabs */}
          <div
            className="flex items-center rounded-lg overflow-hidden p-0.5 gap-0.5"
            style={{ border: "1px solid var(--input-border)", background: "var(--input-bg)" }}
          >
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-all cursor-pointer ${
                    active
                      ? "hover:opacity-90"
                      : "hover:bg-[var(--nav-active-bg)] hover:text-[var(--foreground)]"
                  }`}
                  style={{
                    background: active
                      ? `linear-gradient(135deg, var(--accent-gradient-from), var(--accent-gradient-to))`
                      : "transparent",
                    color: active ? "#ffffff" : "var(--muted)",
                    boxShadow: active
                      ? "0 2px 8px color-mix(in srgb, var(--accent) 35%, transparent)"
                      : undefined,
                  }}
                >
                  <Icon size={12} />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Botão secundário de sincronização Discord */}
          <button
            type="button"
            onClick={() => syncDiscordMenu(false)}
            disabled={syncingDiscord}
            title="Sincronizar Menu /2fa no Discord"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer disabled:opacity-50"
            style={{
              background: "var(--input-bg)",
              border: "1px solid var(--input-border)",
              color: "var(--foreground)",
            }}
          >
            <RefreshCw size={12} className={syncingDiscord ? "animate-spin" : ""} />
            {syncingDiscord ? "Sincronizando..." : "Sincronizar Discord"}
          </button>

          {/* Botão Primário contextual da aba */}
          {tab === "permissoes" && (
            <button
              type="button"
              onClick={openBatchModal}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white transition-all cursor-pointer hover:opacity-90"
              style={{
                background: `linear-gradient(135deg, var(--accent-gradient-from), var(--accent-gradient-to))`,
                boxShadow: "0 2px 8px color-mix(in srgb, var(--accent) 35%, transparent)",
              }}
            >
              <Plus size={14} />
              Liberar Acessos
            </button>
          )}
          {tab === "contas" && (
            <button
              type="button"
              onClick={openNewContaModal}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white transition-all cursor-pointer hover:opacity-90"
              style={{
                background: `linear-gradient(135deg, var(--accent-gradient-from), var(--accent-gradient-to))`,
                boxShadow: "0 2px 8px color-mix(in srgb, var(--accent) 35%, transparent)",
              }}
            >
              <Plus size={14} />
              Nova Conta
            </button>
          )}
          {tab === "colaboradores" && (
            <button
              type="button"
              onClick={openNewColabModal}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white transition-all cursor-pointer hover:opacity-90"
              style={{
                background: `linear-gradient(135deg, var(--accent-gradient-from), var(--accent-gradient-to))`,
                boxShadow: "0 2px 8px color-mix(in srgb, var(--accent) 35%, transparent)",
              }}
            >
              <UserPlus size={14} />
              Novo Colaborador
            </button>
          )}
        </div>
      </div>

      {/* Alerts */}
      {error && (
        <div
          className="mb-4 flex items-center gap-2 px-4 py-3 rounded-lg text-sm"
          style={{
            background: "color-mix(in srgb, var(--danger) 10%, transparent)",
            border: "1px solid color-mix(in srgb, var(--danger) 30%, transparent)",
            color: "var(--danger)",
          }}
        >
          <AlertTriangle size={14} />
          {error}
          <button onClick={() => setError(null)} className="ml-auto cursor-pointer">
            <X size={12} />
          </button>
        </div>
      )}
      {success && (
        <div
          className="mb-4 flex items-center gap-2 px-4 py-3 rounded-lg text-sm"
          style={{
            background: "color-mix(in srgb, var(--success) 10%, transparent)",
            border: "1px solid color-mix(in srgb, var(--success) 30%, transparent)",
            color: "var(--success)",
          }}
        >
          <CheckCircle size={14} />
          {success}
          <button onClick={() => setSuccess(null)} className="ml-auto cursor-pointer">
            <X size={12} />
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {[
          { label: "Total de Contas", value: contas.length, icon: KeyRound, colorVar: "var(--accent-text)" },
          { label: "Contas Ativas", value: contasAtivas.length, icon: CheckCircle, colorVar: "var(--success)" },
          { label: "Acessos Liberados", value: permissoes.length, icon: ShieldCheck, colorVar: "var(--warning)" },
          { label: "Colaboradores", value: colaboradores.length, icon: Users, colorVar: "var(--accent-text)" },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl p-4"
            style={{
              background: `linear-gradient(135deg, var(--card-bg), var(--background))`,
              border: "1px solid var(--card-border)",
            }}
          >
            <div className="flex items-center gap-2 mb-2">
              <stat.icon size={14} style={{ color: stat.colorVar }} />
              <span className="text-xs" style={{ color: "var(--muted)" }}>
                {stat.label}
              </span>
            </div>
            <p className="text-2xl font-bold" style={{ color: stat.colorVar }}>
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm" style={{ color: "var(--muted)" }}>
          Carregando dados...
        </div>
      ) : (
        <>
          {/* 1. ABA ACESSOS (Delegar e Revogar) */}
          {tab === "permissoes" && (
            <div
              className="rounded-xl overflow-hidden"
              style={{
                background: `linear-gradient(135deg, var(--card-bg), var(--background))`,
                border: "1px solid var(--card-border)",
              }}
            >
              <div
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                style={{ borderBottom: "1px solid var(--table-border)" }}
              >
                <span className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
                  Contas & Permissões ({filteredContasPerm.length})
                </span>
                <div className="relative w-full sm:w-72">
                  <Search
                    size={13}
                    className="absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: "var(--muted)" }}
                  />
                  <input
                    type="text"
                    value={searchPerm}
                    onChange={(e) => setSearchPerm(e.target.value)}
                    placeholder="Buscar conta, e-mail ou pessoa..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs outline-none"
                    style={{
                      background: "var(--input-bg)",
                      border: "1px solid var(--input-border)",
                      color: "var(--foreground)",
                    }}
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr style={{ borderBottom: "1px solid var(--table-border)" }}>
                      <th className="text-left px-4 py-3 text-xs font-semibold" style={{ color: "var(--muted)" }}>
                        Conta Google
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold" style={{ color: "var(--muted)" }}>
                        Status
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold" style={{ color: "var(--muted)" }}>
                        Pessoas Liberadas
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold" style={{ color: "var(--muted)" }}>
                        Data
                      </th>
                      <th className="text-right px-4 py-3 text-xs font-semibold" style={{ color: "var(--muted)" }}>
                        Ações
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredContasPerm.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="text-center py-12 text-sm" style={{ color: "var(--muted)" }}>
                          Nenhuma conta encontrada.
                        </td>
                      </tr>
                    ) : (
                      filteredContasPerm.map((c) => {
                        const list = permsByConta.get(c.apelido) ?? [];
                        const latestDate = list.length > 0 ? list[0].criado_em : c.criado_em;
                        const initial = (c.apelido[0] || "C").toUpperCase();
                        return (
                          <tr
                            key={c.id}
                            className="transition-colors"
                            style={{ borderBottom: "1px solid var(--table-border)" }}
                            onMouseEnter={(e) =>
                              (e.currentTarget.style.background = "var(--table-row-hover)")
                            }
                            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                          >
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                <div
                                  className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                                  style={{
                                    background: "color-mix(in srgb, var(--accent) 18%, transparent)",
                                    color: "var(--accent-text)",
                                  }}
                                >
                                  {initial}
                                </div>
                                <div>
                                  <div className="text-sm font-medium" style={{ color: "var(--foreground)" }}>
                                    {c.apelido}
                                  </div>
                                  <div className="text-xs" style={{ color: "var(--muted)" }}>
                                    {c.email}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
                                  style={{
                                    background: c.ativa
                                      ? "color-mix(in srgb, var(--success) 14%, transparent)"
                                      : "color-mix(in srgb, var(--muted) 14%, transparent)",
                                    color: c.ativa ? "var(--success)" : "var(--muted)",
                                  }}
                                >
                                  {c.ativa ? "Ativa" : "Inativa"}
                                </span>
                                {c.acesso_aberto && (
                                  <span
                                    className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium"
                                    style={{
                                      background: "color-mix(in srgb, var(--accent) 16%, transparent)",
                                      color: "var(--accent-text)",
                                    }}
                                  >
                                    Aberta
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => openEditModal(c)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-opacity hover:opacity-80"
                                style={{
                                  background: "var(--input-bg)",
                                  border: "1px solid var(--input-border)",
                                  color: "var(--foreground)",
                                }}
                              >
                                <Users size={12} style={{ color: "var(--accent-text)" }} />
                                {list.length} {list.length === 1 ? "pessoa" : "pessoas"}
                              </button>
                            </td>
                            <td className="px-4 py-3 text-xs" style={{ color: "var(--foreground)" }}>
                              {formatDateShort(latestDate)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(c)}
                                  title="Editar usuários com acesso"
                                  className="p-1.5 rounded-lg transition-colors cursor-pointer hover:bg-white/5"
                                  style={{
                                    border: "1px solid var(--input-border)",
                                    color: "var(--muted)",
                                  }}
                                >
                                  <Pencil size={13} />
                                </button>
                                {list.length > 0 &&
                                  (revokeConfirmApelido === c.apelido ? (
                                    <span className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => handleRevogarConta(c.apelido)}
                                        className="px-2 py-1 rounded text-[11px] font-medium bg-red-600 text-white cursor-pointer"
                                      >
                                        Confirmar
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setRevokeConfirmApelido(null)}
                                        className="px-2 py-1 rounded text-[11px] cursor-pointer"
                                        style={{
                                          border: "1px solid var(--input-border)",
                                          color: "var(--muted)",
                                        }}
                                      >
                                        Não
                                      </button>
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setRevokeConfirmApelido(c.apelido)}
                                      title="Revogar todos os acessos desta conta"
                                      className="p-1.5 rounded-lg transition-colors cursor-pointer hover:bg-red-500/10 text-red-400"
                                      style={{ border: "1px solid var(--input-border)" }}
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  ))}
                              </div>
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

          {/* 2. ABA CONTAS GOOGLE */}
          {tab === "contas" && (
            <div
              className="rounded-xl overflow-hidden"
              style={{
                background: `linear-gradient(135deg, var(--card-bg), var(--background))`,
                border: "1px solid var(--card-border)",
              }}
            >
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr style={{ borderBottom: "1px solid var(--table-border)" }}>
                      <th className="text-left px-4 py-3 text-xs font-semibold" style={{ color: "var(--muted)" }}>
                        Conta
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold" style={{ color: "var(--muted)" }}>
                        Status
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold" style={{ color: "var(--muted)" }}>
                        Visibilidade
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold" style={{ color: "var(--muted)" }}>
                        Clientes
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold" style={{ color: "var(--muted)" }}>
                        Criado em
                      </th>
                      <th className="text-right px-4 py-3 text-xs font-semibold" style={{ color: "var(--muted)" }}>
                        Ações
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {contas.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="text-center py-12 text-sm" style={{ color: "var(--muted)" }}>
                          Nenhuma conta cadastrada.
                        </td>
                      </tr>
                    ) : (
                      contas.map((c) => (
                        <tr
                          key={c.id}
                          className="transition-colors"
                          style={{ borderBottom: "1px solid var(--table-border)" }}
                          onMouseEnter={(e) =>
                            (e.currentTarget.style.background = "var(--table-row-hover)")
                          }
                          onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div
                                className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                                style={{
                                  background: "color-mix(in srgb, var(--accent) 18%, transparent)",
                                  color: "var(--accent-text)",
                                }}
                              >
                                {(c.apelido[0] || "C").toUpperCase()}
                              </div>
                              <div>
                                <div className="text-sm font-medium" style={{ color: "var(--foreground)" }}>
                                  {c.apelido}
                                </div>
                                <div className="text-xs" style={{ color: "var(--muted)" }}>
                                  {c.email}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => handleToggleContaStatus(c)}
                              className="px-2.5 py-0.5 rounded-full text-[11px] font-medium cursor-pointer"
                              style={{
                                background: c.ativa
                                  ? "color-mix(in srgb, var(--success) 14%, transparent)"
                                  : "color-mix(in srgb, var(--muted) 14%, transparent)",
                                color: c.ativa ? "var(--success)" : "var(--muted)",
                              }}
                            >
                              {c.ativa ? "Ativa" : "Inativa"}
                            </button>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className="px-2.5 py-0.5 rounded-full text-[11px] font-medium"
                              style={{
                                background: c.acesso_aberto
                                  ? "color-mix(in srgb, var(--accent) 16%, transparent)"
                                  : "color-mix(in srgb, var(--warning) 16%, transparent)",
                                color: c.acesso_aberto ? "var(--accent-text)" : "var(--warning)",
                              }}
                            >
                              {c.acesso_aberto ? "Aberta" : "Restrita"}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {Array.isArray(c.clientes) && c.clientes.length > 0 ? (
                              <div className="flex flex-wrap gap-1 max-w-xs">
                                {c.clientes.slice(0, 3).map((cli) => (
                                  <span
                                    key={cli}
                                    className="px-2 py-0.5 rounded-md text-[11px]"
                                    style={{
                                      background: "var(--input-bg)",
                                      border: "1px solid var(--input-border)",
                                      color: "var(--foreground)",
                                    }}
                                  >
                                    {cli}
                                  </span>
                                ))}
                                {c.clientes.length > 3 && (
                                  <span className="text-[11px] px-1" style={{ color: "var(--muted)" }}>
                                    +{c.clientes.length - 3}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs" style={{ color: "var(--muted)" }}>
                                —
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs" style={{ color: "var(--foreground)" }}>
                            {formatDateShort(c.criado_em)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => startEditConta(c)}
                              title="Editar conta"
                              className="p-1.5 rounded-lg transition-colors cursor-pointer hover:bg-white/5"
                              style={{
                                border: "1px solid var(--input-border)",
                                color: "var(--muted)",
                              }}
                            >
                              <Pencil size={13} />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. ABA COLABORADORES */}
          {tab === "colaboradores" && (
            <div
              className="rounded-xl overflow-hidden"
              style={{
                background: `linear-gradient(135deg, var(--card-bg), var(--background))`,
                border: "1px solid var(--card-border)",
              }}
            >
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr style={{ borderBottom: "1px solid var(--table-border)" }}>
                      <th className="text-left px-4 py-3 text-xs font-semibold" style={{ color: "var(--muted)" }}>
                        Colaborador
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold" style={{ color: "var(--muted)" }}>
                        Discord User ID
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold" style={{ color: "var(--muted)" }}>
                        Cadastrado em
                      </th>
                      <th className="text-right px-4 py-3 text-xs font-semibold" style={{ color: "var(--muted)" }}>
                        Ações
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {colaboradores.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="text-center py-12 text-sm" style={{ color: "var(--muted)" }}>
                          Nenhum colaborador cadastrado.
                        </td>
                      </tr>
                    ) : (
                      colaboradores.map((c) => (
                        <tr
                          key={c.id}
                          className="transition-colors"
                          style={{ borderBottom: "1px solid var(--table-border)" }}
                          onMouseEnter={(e) =>
                            (e.currentTarget.style.background = "var(--table-row-hover)")
                          }
                          onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div
                                className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                                style={{
                                  background: "color-mix(in srgb, var(--accent) 18%, transparent)",
                                  color: "var(--accent-text)",
                                }}
                              >
                                {(c.nome[0] || "U").toUpperCase()}
                              </div>
                              <span className="text-sm font-medium" style={{ color: "var(--foreground)" }}>
                                {c.nome}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs" style={{ color: "var(--muted)" }}>
                            {c.discord_user_id}
                          </td>
                          <td className="px-4 py-3 text-xs" style={{ color: "var(--foreground)" }}>
                            {formatDateShort(c.criado_em)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => startEditColab(c)}
                                title="Editar colaborador"
                                className="p-1.5 rounded-lg transition-colors cursor-pointer hover:bg-white/5"
                                style={{
                                  border: "1px solid var(--input-border)",
                                  color: "var(--muted)",
                                }}
                              >
                                <Pencil size={13} />
                              </button>
                              {deleteColabConfirmId === c.id ? (
                                <span className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteColab(c.id)}
                                    className="px-2 py-1 rounded text-[11px] font-medium bg-red-600 text-white cursor-pointer"
                                  >
                                    Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteColabConfirmId(null)}
                                    className="px-2 py-1 rounded text-[11px] cursor-pointer"
                                    style={{
                                      border: "1px solid var(--input-border)",
                                      color: "var(--muted)",
                                    }}
                                  >
                                    Não
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setDeleteColabConfirmId(c.id)}
                                  title="Excluir colaborador"
                                  className="p-1.5 rounded-lg transition-colors cursor-pointer hover:bg-red-500/10 text-red-400"
                                  style={{ border: "1px solid var(--input-border)" }}
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 4. ABA LOGS DE AUDITORIA */}
          {tab === "logs" && (
            <div
              className="rounded-xl overflow-hidden"
              style={{
                background: `linear-gradient(135deg, var(--card-bg), var(--background))`,
                border: "1px solid var(--card-border)",
              }}
            >
              <div
                className="px-4 py-3 flex items-center justify-between"
                style={{ borderBottom: "1px solid var(--table-border)" }}
              >
                <span className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
                  Últimos 200 registros de auditoria
                </span>
                <button
                  type="button"
                  onClick={loadAll}
                  className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg cursor-pointer"
                  style={{
                    background: "var(--input-bg)",
                    border: "1px solid var(--input-border)",
                    color: "var(--muted)",
                  }}
                >
                  <RefreshCw size={12} />
                  Atualizar
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr style={{ borderBottom: "1px solid var(--table-border)" }}>
                      <th className="text-left px-4 py-3 text-xs font-semibold" style={{ color: "var(--muted)" }}>
                        Colaborador / ID Discord
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold" style={{ color: "var(--muted)" }}>
                        Conta Solicitada
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold" style={{ color: "var(--muted)" }}>
                        Status
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-semibold" style={{ color: "var(--muted)" }}>
                        Data / Hora
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="text-center py-12 text-sm" style={{ color: "var(--muted)" }}>
                          Nenhum log registrado.
                        </td>
                      </tr>
                    ) : (
                      logs.map((l) => {
                        const colab = colabByDiscordId.get(l.discord_user_id);
                        const permitido = l.status.toUpperCase() === "PERMITIDO";
                        return (
                          <tr
                            key={l.id}
                            className="transition-colors"
                            style={{ borderBottom: "1px solid var(--table-border)" }}
                            onMouseEnter={(e) =>
                              (e.currentTarget.style.background = "var(--table-row-hover)")
                            }
                            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                          >
                            <td className="px-4 py-3">
                              <div className="text-sm font-medium" style={{ color: "var(--foreground)" }}>
                                {colab ? colab.nome : "Desconhecido"}
                              </div>
                              <div className="font-mono text-xs" style={{ color: "var(--muted)" }}>
                                {l.discord_user_id}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-sm font-medium" style={{ color: "var(--foreground)" }}>
                              {l.conta_apelido}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                                style={{
                                  background: permitido
                                    ? "color-mix(in srgb, var(--success) 15%, transparent)"
                                    : "color-mix(in srgb, var(--danger) 15%, transparent)",
                                  color: permitido ? "var(--success)" : "var(--danger)",
                                }}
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

      {/* MODAL 1: Liberar Acessos em Lote */}
      {showBatchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleLiberarAcesso}
            className="w-full max-w-lg rounded-xl shadow-2xl overflow-hidden"
            style={{
              background: "var(--card-bg)",
              border: "1px solid var(--card-border)",
            }}
          >
            <div
              className="px-5 py-4 flex items-center justify-between"
              style={{ borderBottom: "1px solid var(--table-border)" }}
            >
              <h3 className="text-base font-semibold" style={{ color: "var(--foreground)" }}>
                Liberar Acessos em Lote
              </h3>
              <button
                type="button"
                onClick={() => setShowBatchModal(false)}
                className="p-1 rounded-lg cursor-pointer hover:bg-white/5"
                style={{ color: "var(--muted)" }}
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--muted)" }}>
                  Conta Google (ativas)
                </label>
                <select
                  value={selectedConta}
                  onChange={(e) => setSelectedConta(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                  style={{
                    background: "var(--input-bg)",
                    border: "1px solid var(--input-border)",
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
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                    Colaboradores ({selectedColabIds.length} selecionado(s))
                  </label>
                  {colaboradores.length > 0 && (
                    <div className="flex items-center gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedColabIds(colaboradores.map((c) => c.discord_user_id))
                        }
                        className="underline cursor-pointer"
                        style={{ color: "var(--accent-text)" }}
                      >
                        Todos
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedColabIds([])}
                        className="underline cursor-pointer"
                        style={{ color: "var(--muted)" }}
                      >
                        Limpar
                      </button>
                    </div>
                  )}
                </div>

                <div
                  className="max-h-60 overflow-y-auto rounded-lg"
                  style={{
                    background: "var(--input-bg)",
                    border: "1px solid var(--input-border)",
                  }}
                >
                  {colaboradores.length === 0 ? (
                    <p className="text-xs text-center py-4" style={{ color: "var(--muted)" }}>
                      Nenhum colaborador cadastrado.
                    </p>
                  ) : (
                    colaboradores.map((c) => {
                      const checked = selectedColabIds.includes(c.discord_user_id);
                      return (
                        <label
                          key={c.id}
                          className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-white/5 text-sm cursor-pointer last:border-b-0"
                          style={{
                            color: "var(--foreground)",
                            borderBottom: "1px solid var(--table-border)",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleColabSelection(c.discord_user_id)}
                          />
                          <span className="truncate font-medium">{c.nome}</span>
                          <span className="font-mono text-xs ml-auto" style={{ color: "var(--muted)" }}>
                            {c.discord_user_id}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            <div
              className="px-5 py-3.5 flex items-center justify-end gap-2"
              style={{ borderTop: "1px solid var(--table-border)" }}
            >
              <button
                type="button"
                onClick={() => setShowBatchModal(false)}
                className="px-4 py-2 rounded-lg text-xs font-medium cursor-pointer"
                style={{
                  border: "1px solid var(--input-border)",
                  color: "var(--muted)",
                }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingPerm}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                style={{
                  background: `linear-gradient(135deg, var(--accent-gradient-from), var(--accent-gradient-to))`,
                }}
              >
                <Check size={14} />
                {savingPerm ? "Liberando..." : `Liberar Acesso (${selectedColabIds.length})`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 2: Editar Acessos de uma Conta */}
      {modalConta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            className="w-full max-w-lg rounded-xl shadow-2xl overflow-hidden"
            style={{
              background: "var(--card-bg)",
              border: "1px solid var(--card-border)",
            }}
          >
            <div
              className="px-5 py-4 flex items-center justify-between"
              style={{ borderBottom: "1px solid var(--table-border)" }}
            >
              <div>
                <h3 className="text-base font-semibold" style={{ color: "var(--foreground)" }}>
                  Gerenciar Acessos — {modalConta.apelido}
                </h3>
                <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                  {modalConta.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalConta(null)}
                className="p-1 rounded-lg hover:bg-white/5 cursor-pointer"
                style={{ color: "var(--muted)" }}
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span style={{ color: "var(--muted)" }}>
                  {modalSelectedIds.length} colaborador(es) com acesso
                </span>
                {colaboradores.length > 0 && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setModalSelectedIds(colaboradores.map((c) => c.discord_user_id))
                      }
                      className="underline cursor-pointer"
                      style={{ color: "var(--accent-text)" }}
                    >
                      Selecionar todos
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalSelectedIds([])}
                      className="underline cursor-pointer"
                      style={{ color: "var(--muted)" }}
                    >
                      Remover todos
                    </button>
                  </div>
                )}
              </div>

              <div
                className="max-h-72 overflow-y-auto rounded-lg"
                style={{
                  background: "var(--input-bg)",
                  border: "1px solid var(--input-border)",
                }}
              >
                {colaboradores.length === 0 ? (
                  <p className="text-sm text-center py-6" style={{ color: "var(--muted)" }}>
                    Nenhum colaborador cadastrado.
                  </p>
                ) : (
                  colaboradores.map((c) => {
                    const checked = modalSelectedIds.includes(c.discord_user_id);
                    return (
                      <label
                        key={c.id}
                        className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-white/5 text-sm cursor-pointer last:border-b-0"
                        style={{
                          color: "var(--foreground)",
                          borderBottom: "1px solid var(--table-border)",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleModalColab(c.discord_user_id)}
                        />
                        <span className="font-medium truncate">{c.nome}</span>
                        <span className="font-mono text-xs ml-auto" style={{ color: "var(--muted)" }}>
                          {c.discord_user_id}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <div
              className="px-5 py-3.5 flex items-center justify-end gap-2"
              style={{ borderTop: "1px solid var(--table-border)" }}
            >
              <button
                type="button"
                onClick={() => setModalConta(null)}
                className="px-4 py-2 rounded-lg text-xs font-medium cursor-pointer"
                style={{
                  border: "1px solid var(--input-border)",
                  color: "var(--muted)",
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveModal}
                disabled={savingModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                style={{
                  background: `linear-gradient(135deg, var(--accent-gradient-from), var(--accent-gradient-to))`,
                }}
              >
                <Save size={14} />
                {savingModal ? "Salvando..." : "Salvar Acessos"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Cadastrar / Editar Conta Google */}
      {showContaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSaveConta}
            className="w-full max-w-md rounded-xl shadow-2xl overflow-hidden"
            style={{
              background: "var(--card-bg)",
              border: "1px solid var(--card-border)",
            }}
          >
            <div
              className="px-5 py-4 flex items-center justify-between"
              style={{ borderBottom: "1px solid var(--table-border)" }}
            >
              <h3 className="text-base font-semibold" style={{ color: "var(--foreground)" }}>
                {editingContaId !== null ? "Editar Conta Google" : "Nova Conta Google"}
              </h3>
              <button
                type="button"
                onClick={() => setShowContaModal(false)}
                className="p-1 rounded-lg hover:bg-white/5 cursor-pointer"
                style={{ color: "var(--muted)" }}
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--muted)" }}>
                  Apelido (lowercase, sem espaços)
                </label>
                <input
                  type="text"
                  value={contaApelido}
                  onChange={(e) => setContaApelido(formatApelido(e.target.value))}
                  placeholder="ex: google_ads_principal"
                  className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                  style={{
                    background: "var(--input-bg)",
                    border: "1px solid var(--input-border)",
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
                  className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                  style={{
                    background: "var(--input-bg)",
                    border: "1px solid var(--input-border)",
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
                    className="w-full pl-3 pr-10 py-2 rounded-lg text-sm outline-none"
                    style={{
                      background: "var(--input-bg)",
                      border: "1px solid var(--input-border)",
                      color: "var(--foreground)",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                    style={{ color: "var(--muted)" }}
                  >
                    {showSecret ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-sm cursor-pointer" style={{ color: "var(--foreground)" }}>
                  <input
                    type="checkbox"
                    checked={contaAberto}
                    onChange={(e) => setContaAberto(e.target.checked)}
                  />
                  Acesso Aberto (qualquer colaborador)
                </label>
                <label className="inline-flex items-center gap-2 text-sm cursor-pointer" style={{ color: "var(--foreground)" }}>
                  <input
                    type="checkbox"
                    checked={contaAtiva}
                    onChange={(e) => setContaAtiva(e.target.checked)}
                  />
                  Conta Ativa
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--muted)" }}>
                  Clientes vinculados a esta chave ({contaClientes.length})
                </label>
                <div className="flex gap-2 mb-2">
                  <input
                    type="text"
                    value={novoClienteInput}
                    onChange={(e) => setNovoClienteInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddCliente();
                      }
                    }}
                    placeholder="Nome do cliente (ou separe por vírgula)"
                    className="flex-1 px-3 py-2 rounded-lg text-sm outline-none"
                    style={{
                      background: "var(--input-bg)",
                      border: "1px solid var(--input-border)",
                      color: "var(--foreground)",
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleAddCliente}
                    className="px-3 py-2 rounded-lg text-xs font-medium cursor-pointer"
                    style={{
                      background: "var(--input-bg)",
                      border: "1px solid var(--input-border)",
                      color: "var(--foreground)",
                    }}
                  >
                    Adicionar
                  </button>
                </div>
                <div
                  className="max-h-36 overflow-y-auto rounded-lg"
                  style={{
                    background: "var(--input-bg)",
                    border: "1px solid var(--input-border)",
                  }}
                >
                  {contaClientes.length === 0 ? (
                    <p className="text-xs text-center py-3" style={{ color: "var(--muted)" }}>
                      Nenhum cliente vinculado.
                    </p>
                  ) : (
                    contaClientes.map((cli) => (
                      <div
                        key={cli}
                        className="flex items-center justify-between px-3 py-2 text-sm last:border-b-0"
                        style={{
                          color: "var(--foreground)",
                          borderBottom: "1px solid var(--table-border)",
                        }}
                      >
                        <span className="truncate">{cli}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveCliente(cli)}
                          className="p-1 rounded hover:bg-red-500/10 text-red-400 cursor-pointer"
                          title="Remover cliente"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div
              className="px-5 py-3.5 flex items-center justify-end gap-2"
              style={{ borderTop: "1px solid var(--table-border)" }}
            >
              <button
                type="button"
                onClick={() => setShowContaModal(false)}
                className="px-4 py-2 rounded-lg text-xs font-medium cursor-pointer"
                style={{
                  border: "1px solid var(--input-border)",
                  color: "var(--muted)",
                }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingConta}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                style={{
                  background: `linear-gradient(135deg, var(--accent-gradient-from), var(--accent-gradient-to))`,
                }}
              >
                <Save size={14} />
                {savingConta ? "Salvando..." : editingContaId !== null ? "Atualizar" : "Cadastrar"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 4: Cadastrar / Editar Colaborador */}
      {showColabModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSaveColab}
            className="w-full max-w-md rounded-xl shadow-2xl overflow-hidden"
            style={{
              background: "var(--card-bg)",
              border: "1px solid var(--card-border)",
            }}
          >
            <div
              className="px-5 py-4 flex items-center justify-between"
              style={{ borderBottom: "1px solid var(--table-border)" }}
            >
              <h3 className="text-base font-semibold" style={{ color: "var(--foreground)" }}>
                {editingColabId !== null ? "Editar Colaborador" : "Novo Colaborador"}
              </h3>
              <button
                type="button"
                onClick={() => setShowColabModal(false)}
                className="p-1 rounded-lg hover:bg-white/5 cursor-pointer"
                style={{ color: "var(--muted)" }}
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--muted)" }}>
                  Nome do Colaborador
                </label>
                <input
                  type="text"
                  value={colabNome}
                  onChange={(e) => setColabNome(e.target.value)}
                  placeholder="Ex: João Silva"
                  className="w-full px-3 py-2 rounded-lg text-sm outline-none"
                  style={{
                    background: "var(--input-bg)",
                    border: "1px solid var(--input-border)",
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
                  className="w-full px-3 py-2 rounded-lg text-sm font-mono outline-none"
                  style={{
                    background: "var(--input-bg)",
                    border: "1px solid var(--input-border)",
                    color: "var(--foreground)",
                  }}
                />
              </div>
            </div>

            <div
              className="px-5 py-3.5 flex items-center justify-end gap-2"
              style={{ borderTop: "1px solid var(--table-border)" }}
            >
              <button
                type="button"
                onClick={() => setShowColabModal(false)}
                className="px-4 py-2 rounded-lg text-xs font-medium cursor-pointer"
                style={{
                  border: "1px solid var(--input-border)",
                  color: "var(--muted)",
                }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingColab}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                style={{
                  background: `linear-gradient(135deg, var(--accent-gradient-from), var(--accent-gradient-to))`,
                }}
              >
                <Save size={14} />
                {savingColab ? "Salvando..." : editingColabId !== null ? "Atualizar" : "Cadastrar"}
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardLayout>
  );
}
