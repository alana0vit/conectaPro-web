import { useCallback, useEffect, useRef, useState } from "react";
import { Client } from "@stomp/stompjs";
import { toast } from "react-toastify";
import api from "../services/api";

// O backend publica uma cópia de cada mensagem na fila pessoal do destinatário
// (/user/queue/notifications), então dá para avisar sem esperar o refresh.
const urlWebSocket = () => {
  const base = import.meta.env.VITE_API_URL || "http://localhost:8080";
  return `${base.replace(/^http/, "ws").replace(/\/$/, "")}/ws`;
};

/**
 * Mantém a contagem de mensagens não lidas por demanda.
 *
 * @param {number} usuarioId        id do usuário logado
 * @param {number|null} demandaAberta id da demanda cujo chat está aberto agora
 */
export default function useChatNotificacoes(usuarioId, demandaAberta) {
  const [naoLidas, setNaoLidas] = useState({});

  // Em ref porque o callback da assinatura é criado uma vez e precisa
  // enxergar o valor atual sem reabrir a conexão a cada troca de tela.
  const demandaAbertaRef = useRef(demandaAberta);
  useEffect(() => {
    demandaAbertaRef.current = demandaAberta;
  }, [demandaAberta]);

  const recarregar = useCallback(async () => {
    if (!usuarioId) return;
    try {
      const res = await api.get("/api/messages/unread");
      setNaoLidas(res.data && typeof res.data === "object" ? res.data : {});
    } catch {
      /* indicador opcional: nunca derruba a tela */
    }
  }, [usuarioId]);

  const marcarLidas = useCallback((demandId) => {
    setNaoLidas((atuais) => {
      const copia = { ...atuais };
      delete copia[demandId];
      return copia;
    });
  }, []);

  // A IIFE assíncrona deixa explícito que o setState só acontece depois
  // da resposta da API, e não de forma síncrona durante o efeito.
  useEffect(() => {
    (async () => {
      await recarregar();
    })();
  }, [recarregar]);

  useEffect(() => {
    if (!usuarioId) return undefined;

    const guardado = localStorage.getItem("@ConectaPro:user");
    const token = guardado ? JSON.parse(guardado)?.token : null;
    if (!token) return undefined;

    const cliente = new Client({
      brokerURL: urlWebSocket(),
      connectHeaders: { Authorization: `Bearer ${token}` },
      reconnectDelay: 8000,
      heartbeatIncoming: 15000,
      heartbeatOutgoing: 15000,
      onConnect: () => {
        cliente.subscribe("/user/queue/notifications", (frame) => {
          let msg;
          try {
            msg = JSON.parse(frame.body);
          } catch {
            return;
          }

          // A fila é só do destinatário, mas a checagem protege contra
          // contar a própria mensagem caso o backend mude esse comportamento.
          if (Number(msg.senderId) === Number(usuarioId)) return;

          // Chat já aberto nessa demanda: o usuário está vendo, não há o que avisar.
          if (Number(msg.demandId) === Number(demandaAbertaRef.current)) return;

          setNaoLidas((atuais) => ({
            ...atuais,
            [msg.demandId]: (Number(atuais[msg.demandId]) || 0) + 1,
          }));

          toast.info(`Nova mensagem de ${msg.senderName || "um contato"}`, {
            toastId: `msg-${msg.demandId}`,
          });
        });
      },
    });

    cliente.activate();
    return () => cliente.deactivate();
  }, [usuarioId]);

  return { naoLidas, marcarLidas, recarregar };
}