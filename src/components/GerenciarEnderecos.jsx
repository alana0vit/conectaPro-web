import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import api from "../services/api";
import { extrairMensagemErro } from "../utils/errorUtils";
import "./GerenciarEnderecos.css";

const FORM_VAZIO = {
  zipCode: "",
  street: "",
  number: "",
  neighborhood: "",
  city: "",
  state: "",
  supplement: "",
};

const soDigitos = (v) => String(v || "").replace(/\D/g, "");

const formatarCep = (v) => {
  const d = soDigitos(v).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
};

function GerenciarEnderecos({ userId }) {
  const [enderecos, setEnderecos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [buscandoCep, setBuscandoCep] = useState(false);

  // null = formulário fechado | "novo" = criando | <id> = editando aquele endereço
  const [emEdicao, setEmEdicao] = useState(null);
  const [form, setForm] = useState(FORM_VAZIO);
  const [confirmarExclusao, setConfirmarExclusao] = useState(null);
  const [excluindo, setExcluindo] = useState(false);

  const carregar = useCallback(async () => {
    if (!userId) return;
    try {
      setCarregando(true);
      const res = await api.get(`/api/user/${userId}/addresses`);
      setEnderecos(Array.isArray(res.data) ? res.data : []);
    } catch (error) {
      console.error("Erro ao carregar endereços:", error);
      toast.error(extrairMensagemErro(error, "Não foi possível carregar seus endereços."));
    } finally {
      setCarregando(false);
    }
  }, [userId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const alterarCampo = (campo, valor) => {
    setForm((atual) => ({ ...atual, [campo]: valor }));
  };

  const buscarPorCep = async (cep) => {
    const cepLimpo = soDigitos(cep);
    if (cepLimpo.length !== 8) return;
    try {
      setBuscandoCep(true);
      const res = await fetch(`https://viacep.com.br/ws/${cepLimpo}/json/`);
      const dados = await res.json();
      if (dados.erro) {
        toast.warning("CEP não encontrado. Preencha o endereço manualmente.");
        return;
      }
      setForm((atual) => ({
        ...atual,
        street: dados.logradouro || atual.street,
        neighborhood: dados.bairro || atual.neighborhood,
        city: dados.localidade || atual.city,
        state: dados.uf || atual.state,
      }));
    } catch {
      toast.warning("Não foi possível buscar o CEP. Preencha manualmente.");
    } finally {
      setBuscandoCep(false);
    }
  };

  const abrirNovo = () => {
    setForm(FORM_VAZIO);
    setEmEdicao("novo");
  };

  const abrirEdicao = (endereco) => {
    setForm({
      zipCode: formatarCep(endereco.zipCode),
      street: endereco.street || "",
      number: endereco.number || "",
      neighborhood: endereco.neighborhood || "",
      city: endereco.city || "",
      state: endereco.state || "",
      supplement: endereco.supplement || "",
    });
    setEmEdicao(endereco.id);
  };

  const fechar = () => {
    setEmEdicao(null);
    setForm(FORM_VAZIO);
  };

  const validar = () => {
    if (soDigitos(form.zipCode).length !== 8) {
      toast.warning("Informe um CEP válido, com 8 dígitos.");
      return false;
    }
    if (!form.street.trim() || !form.neighborhood.trim() || !form.city.trim()) {
      toast.warning("Rua, bairro e cidade são obrigatórios.");
      return false;
    }
    if (form.state.trim().length !== 2) {
      toast.warning("O estado deve ter 2 letras (ex.: PE).");
      return false;
    }
    return true;
  };

  const salvar = async () => {
    if (!validar() || salvando) return;

    const payload = {
      zipCode: formatarCep(form.zipCode),
      street: form.street.trim(),
      number: form.number.trim() || null,
      neighborhood: form.neighborhood.trim(),
      city: form.city.trim(),
      state: form.state.trim().toUpperCase(),
      supplement: form.supplement.trim() || null,
    };

    try {
      setSalvando(true);
      const resposta =
        emEdicao === "novo"
          ? await api.post(`/api/user/${userId}/addresses`, payload)
          : await api.put(`/api/user/address/${emEdicao}`, payload);

      toast.success(
        emEdicao === "novo" ? "Endereço adicionado." : "Endereço atualizado.",
      );

      // O backend avisa quando não conseguiu localizar o endereço no mapa.
      const aviso = resposta?.data?.geocodingWarning;
      if (aviso) toast.warning(aviso);

      fechar();
      await carregar();
    } catch (error) {
      console.error("Erro ao salvar endereço:", error);
      toast.error(extrairMensagemErro(error, "Não foi possível salvar o endereço."));
    } finally {
      setSalvando(false);
    }
  };

  // Sem <form>, o Enter não submete sozinho: replicamos o comportamento esperado.
  const aoTeclar = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      salvar();
    }
  };

  const excluir = async () => {
    if (!confirmarExclusao || excluindo) return;
    try {
      setExcluindo(true);
      await api.delete(`/api/user/address/${confirmarExclusao.id}`);
      toast.success("Endereço removido.");
      setConfirmarExclusao(null);
      if (emEdicao === confirmarExclusao.id) fechar();
      await carregar();
    } catch (error) {
      console.error("Erro ao remover endereço:", error);
      toast.error(extrairMensagemErro(error, "Não foi possível remover o endereço."));
    } finally {
      setExcluindo(false);
    }
  };

  const semCoordenada = (e) => e.latitude === null || e.longitude === null;
  const foraDoMapa = enderecos.filter(semCoordenada).length;

  return (
    <section className="enderecos">
      <div className="enderecos-cabecalho">
        <div>
          <h3>Meus endereços</h3>
          <p>
            Usados para localizar você no mapa e para indicar onde o serviço será
            realizado.
          </p>
        </div>
        {emEdicao === null && (
          <button type="button" className="enderecos-btn-novo" onClick={abrirNovo}>
            <i className="bi bi-plus-lg"></i> Adicionar
          </button>
        )}
      </div>

      {foraDoMapa > 0 && (
        <div className="enderecos-aviso">
          <i className="bi bi-geo-alt"></i>
          {foraDoMapa === 1
            ? "1 endereço não foi localizado no mapa e não aparece em buscas por proximidade."
            : `${foraDoMapa} endereços não foram localizados no mapa e não aparecem em buscas por proximidade.`}{" "}
          Revise o CEP e o número para tentar novamente.
        </div>
      )}

      {carregando ? (
        <p className="enderecos-estado">Carregando endereços...</p>
      ) : enderecos.length === 0 && emEdicao === null ? (
        <p className="enderecos-estado">
          Você ainda não cadastrou nenhum endereço.
        </p>
      ) : (
        <ul className="enderecos-lista">
          {enderecos.map((endereco) => (
            <li key={endereco.id} className="enderecos-item">
              <div className="enderecos-item-texto">
                <strong>
                  {endereco.street}
                  {endereco.number ? `, ${endereco.number}` : ""}
                </strong>
                <span>
                  {[endereco.neighborhood, endereco.city, endereco.state]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                <span className="enderecos-item-cep">
                  CEP {formatarCep(endereco.zipCode)}
                  {endereco.supplement ? ` — ${endereco.supplement}` : ""}
                </span>

                {semCoordenada(endereco) ? (
                  <span className="enderecos-etiqueta sem-mapa">
                    <i className="bi bi-exclamation-circle"></i> Não localizado no mapa
                  </span>
                ) : (
                  <span className="enderecos-etiqueta no-mapa">
                    <i className="bi bi-check-circle"></i> No mapa
                  </span>
                )}
              </div>

              <div className="enderecos-item-acoes">
                <button
                  type="button"
                  onClick={() => abrirEdicao(endereco)}
                  disabled={salvando || excluindo}
                  title="Editar"
                  aria-label="Editar endereço"
                >
                  <i className="bi bi-pencil"></i>
                </button>
                <button
                  type="button"
                  className="perigo"
                  onClick={() => setConfirmarExclusao(endereco)}
                  disabled={salvando || excluindo}
                  title="Remover"
                  aria-label="Remover endereço"
                >
                  <i className="bi bi-trash"></i>
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {emEdicao !== null && (
        <div className="enderecos-form" onKeyDown={aoTeclar}>
          <h4>{emEdicao === "novo" ? "Novo endereço" : "Editar endereço"}</h4>

          <div className="enderecos-linha">
            <div className="enderecos-campo cep">
              <label>CEP *</label>
              <input
                type="text"
                inputMode="numeric"
                placeholder="00000-000"
                value={form.zipCode}
                maxLength={9}
                onChange={(e) => alterarCampo("zipCode", formatarCep(e.target.value))}
                onBlur={(e) => buscarPorCep(e.target.value)}
                disabled={salvando}
              />
              {buscandoCep && <small>Buscando...</small>}
            </div>

            <div className="enderecos-campo">
              <label>Rua *</label>
              <input
                type="text"
                value={form.street}
                onChange={(e) => alterarCampo("street", e.target.value)}
                disabled={salvando}
              />
            </div>

            <div className="enderecos-campo numero">
              <label>Número</label>
              <input
                type="text"
                value={form.number}
                onChange={(e) => alterarCampo("number", e.target.value)}
                disabled={salvando}
              />
            </div>
          </div>

          <div className="enderecos-linha">
            <div className="enderecos-campo">
              <label>Bairro *</label>
              <input
                type="text"
                value={form.neighborhood}
                onChange={(e) => alterarCampo("neighborhood", e.target.value)}
                disabled={salvando}
              />
            </div>

            <div className="enderecos-campo">
              <label>Cidade *</label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => alterarCampo("city", e.target.value)}
                disabled={salvando}
              />
            </div>

            <div className="enderecos-campo uf">
              <label>UF *</label>
              <input
                type="text"
                value={form.state}
                maxLength={2}
                onChange={(e) =>
                  alterarCampo("state", e.target.value.replace(/[^a-zA-Z]/g, "").toUpperCase())
                }
                disabled={salvando}
              />
            </div>
          </div>

          <div className="enderecos-campo">
            <label>Complemento</label>
            <input
              type="text"
              placeholder="Apartamento, bloco, ponto de referência"
              value={form.supplement}
              onChange={(e) => alterarCampo("supplement", e.target.value)}
              disabled={salvando}
            />
          </div>

          <div className="enderecos-form-acoes">
            <button
              type="button"
              className="enderecos-btn-cancelar"
              onClick={fechar}
              disabled={salvando}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="enderecos-btn-salvar"
              onClick={salvar}
              disabled={salvando}
            >
              {salvando ? "Salvando..." : "Salvar endereço"}
            </button>
          </div>
        </div>
      )}

      {confirmarExclusao && (
        <div
          className="modal-overlay"
          onClick={() => !excluindo && setConfirmarExclusao(null)}
        >
          <div
            className="modal-container enderecos-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="enderecos-modal-icone">
              <i className="bi bi-exclamation-triangle-fill"></i>
            </div>
            <h3>Remover este endereço?</h3>
            <p>
              {confirmarExclusao.street}
              {confirmarExclusao.number ? `, ${confirmarExclusao.number}` : ""} —{" "}
              {confirmarExclusao.neighborhood}
            </p>
            <p className="enderecos-modal-aviso">
              Solicitações já criadas com este endereço não são afetadas. Se for seu
              único endereço, você precisará cadastrar outro para solicitar serviços.
            </p>
            <div className="enderecos-modal-acoes">
              <button
                type="button"
                className="enderecos-btn-cancelar"
                onClick={() => setConfirmarExclusao(null)}
                disabled={excluindo}
              >
                Manter
              </button>
              <button
                type="button"
                className="enderecos-btn-excluir"
                onClick={excluir}
                disabled={excluindo}
              >
                {excluindo ? "Removendo..." : "Sim, remover"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default GerenciarEnderecos;