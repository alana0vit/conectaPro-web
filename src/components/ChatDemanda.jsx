import { useCallback, useEffect, useRef, useState } from "react";
import { Client } from "@stomp/stompjs";
import { toast } from "react-toastify";
import api from "../services/api";
import { extrairMensagemErro } from "../utils/errorUtils";
import "./ChatDemanda.css";

const LIMITE_MENSAGEM = 1000;

// O backend expõe WebSocket puro em /ws (sem SockJS) e usa STOMP por cima.
const urlWebSocket = () => {
  const base = import.meta.env.VITE_API_URL || "http://localhost:8080";
  return `${base.replace(/^http/, "ws").replace(/\/$/, "")}/ws`;
};

const horaDe = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
};

const diaDe = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hoje = new Date();
  const ontem = new Date();
  ontem.setDate(hoje.getDate() - 1);
  const mesmoDia = (a, b) => a.toDateString() === b.toDateString();
  if (mesmoDia(d, hoje)) return "Hoje";
  if (mesmoDia(d, ontem)) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
};

function ChatDemanda({ demanda, usuarioId, nomeOutraParte, onFechar, onLidas }) {
  const demandId = demanda?.id;

  const [mensagens, setMensagens] = useState([]);
  const [texto, setTexto] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [conectado, setConectado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [bloqueio, setBloqueio] = useState(null);

  const clienteRef = useRef(null);
  const fimRef = useRef(null);
  const entradaRef = useRef(null);

  // onLidas vive numa ref de propósito: o pai recria essa função a cada render,
  // e tê-la como dependência do efeito abaixo criaria um laço infinito
  // (efeito -> onLidas -> render do pai -> nova função -> efeito...).
  const onLidasRef = useRef(onLidas);
  useEffect(() => {
    onLidasRef.current = onLidas;
  });

  // Evita duplicar uma mensagem que chega pelo tópico e também pela resposta do POST.
  const acrescentar = useCallback((nova) => {
    setMensagens((atuais) =>
      atuais.some((m) => m.id === nova.id) ? atuais : [...atuais, nova],
    );
  }, []);

  // Histórico + marcar como lidas.
  useEffect(() => {
    if (!demandId) return undefined;
    let ativo = true;

    (async () => {
      try {
        setCarregando(true);
        const res = await api.get(`/api/demand/${demandId}/messages`);
        if (!ativo) return;
        setMensagens(Array.isArray(res.data) ? res.data : []);
        setBloqueio(null);

        await api.post(`/api/demand/${demandId}/messages/read`);
        onLidasRef.current?.(demandId);
      } catch (error) {
        if (!ativo) return;
        const status = error?.response?.status;
        // 409/403: o backend recusa o chat fora de AGUARDANDO/FECHADO ou para quem não participa.
        setBloqueio(
          extrairMensagemErro(
            error,
            status === 403
              ? "Você não participa desta conversa."
              : "Não foi possível abrir a conversa agora.",
          ),
        );
      } finally {
        if (ativo) setCarregando(false);
      }
    })();

    return () => {
      ativo = false;
    };
  }, [demandId]);

  // Conexão em tempo real.
  useEffect(() => {
    if (!demandId) return undefined;

    const guardado = localStorage.getItem("@ConectaPro:user");
    const token = guardado ? JSON.parse(guardado)?.token : null;
    if (!token) return undefined;

    const cliente = new Client({
      brokerURL: urlWebSocket(),
      // O navegador não envia o header Authorization no handshake: o JWT vai no frame CONNECT.
      connectHeaders: { Authorization: `Bearer ${token}` },
      reconnectDelay: 4000,
      heartbeatIncoming: 15000,
      heartbeatOutgoing: 15000,
      onConnect: () => {
        setConectado(true);
        cliente.subscribe(`/topic/demand.${demandId}`, (frame) => {
          try {
            acrescentar(JSON.parse(frame.body));
          } catch {
            /* frame inesperado: ignora em vez de quebrar a tela */
          }
        });
        // Erros de regra chegam só para quem enviou.
        cliente.subscribe("/user/queue/errors", (frame) => {
          try {
            const corpo = JSON.parse(frame.body);
            toast.error(corpo?.message || "Não foi possível enviar a mensagem.");
          } catch {
            toast.error("Não foi possível enviar a mensagem.");
          }
          setEnviando(false);
        });
      },
      onDisconnect: () => setConectado(false),
      onWebSocketClose: () => setConectado(false),
      onStompError: () => setConectado(false),
    });

    cliente.activate();
    clienteRef.current = cliente;

    return () => {
      clienteRef.current = null;
      cliente.deactivate();
    };
  }, [demandId, acrescentar]);

  useEffect(() => {
    fimRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [mensagens, carregando]);

  useEffect(() => {
    if (!carregando && !bloqueio) entradaRef.current?.focus();
  }, [carregando, bloqueio]);

  useEffect(() => {
    const aoTeclar = (e) => {
      if (e.key === "Escape") onFechar?.();
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [onFechar]);

  const enviar = async () => {
    const conteudo = texto.trim();
    if (!conteudo || enviando || bloqueio) return;

    setEnviando(true);

    // Em tempo real quando há conexão; o POST é o caminho alternativo.
    if (clienteRef.current?.connected) {
      try {
        clienteRef.current.publish({
          destination: `/app/demand/${demandId}/send`,
          body: JSON.stringify({ content: conteudo.slice(0, LIMITE_MENSAGEM) }),
        });
        setTexto("");
        setEnviando(false);
        return;
      } catch {
        /* cai no REST abaixo */
      }
    }

    try {
      const res = await api.post(`/api/demand/${demandId}/messages`, {
        content: conteudo.slice(0, LIMITE_MENSAGEM),
      });
      acrescentar(res.data);
      setTexto("");
    } catch (error) {
      toast.error(extrairMensagemErro(error, "Não foi possível enviar a mensagem."));
    } finally {
      setEnviando(false);
    }
  };

  const aoTeclarNaEntrada = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      enviar();
    }
  };

  let diaAnterior = null;

  return (
    <div className="chatd-overlay" onClick={onFechar}>
      <section
        className="chatd-painel"
        role="dialog"
        aria-label="Conversa da solicitação"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="chatd-cabecalho">
          <div className="chatd-cabecalho-info">
            <strong>{nomeOutraParte || "Conversa"}</strong>
            <small>{demanda?.title}</small>
          </div>
          <div className="chatd-cabecalho-acoes">
            <span
              className={`chatd-estado ${conectado ? "online" : "offline"}`}
              title={conectado ? "Conectado" : "Reconectando..."}
            >
              <i className="bi bi-circle-fill"></i>
              {conectado ? "Em tempo real" : "Reconectando"}
            </span>
            <button type="button" onClick={onFechar} aria-label="Fechar conversa">
              <i className="bi bi-x-lg"></i>
            </button>
          </div>
        </header>

        <div className="chatd-mensagens">
          {carregando ? (
            <p className="chatd-estado-vazio">Carregando conversa...</p>
          ) : bloqueio ? (
            <div className="chatd-bloqueio">
              <i className="bi bi-lock"></i>
              <p>{bloqueio}</p>
            </div>
          ) : mensagens.length === 0 ? (
            <p className="chatd-estado-vazio">
              Nenhuma mensagem ainda. Combine os detalhes do serviço por aqui.
            </p>
          ) : (
            mensagens.map((m) => {
              const minha = Number(m.senderId) === Number(usuarioId);
              const dia = diaDe(m.sentAt);
              const mostrarDia = dia && dia !== diaAnterior;
              diaAnterior = dia;

              return (
                <div key={m.id} className="chatd-linha">
                  {mostrarDia && <span className="chatd-separador-dia">{dia}</span>}
                  <div className={`chatd-balao ${minha ? "minha" : "dele"}`}>
                    {!minha && <span className="chatd-autor">{m.senderName}</span>}
                    <p>{m.content}</p>
                    <span className="chatd-hora">
                      {horaDe(m.sentAt)}
                      {minha && m.readAt && (
                        <i className="bi bi-check2-all chatd-lida" title="Lida"></i>
                      )}
                    </span>
                  </div>
                </div>
              );
            })
          )}
          <div ref={fimRef} />
        </div>

        {!bloqueio && (
          <div className="chatd-entrada">
            <textarea
              ref={entradaRef}
              rows={1}
              value={texto}
              maxLength={LIMITE_MENSAGEM}
              placeholder="Escreva sua mensagem..."
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={aoTeclarNaEntrada}
              disabled={carregando}
            />
            <button
              type="button"
              onClick={enviar}
              disabled={enviando || carregando || !texto.trim()}
              aria-label="Enviar mensagem"
            >
              <i className="bi bi-send-fill"></i>
            </button>
          </div>
        )}

        {!bloqueio && (
          <small className="chatd-aviso">
            Combine tudo por aqui: conversas fora da plataforma não têm suporte do ConectaPro.
          </small>
        )}
      </section>
    </div>
  );
}

export default ChatDemanda;