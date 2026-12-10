import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import BackButton from "../../components/BackButton";
import api from "../../services/api";
import "./Login.css";

const Login = () => {
  const navigate = useNavigate();
  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm();

  const [showPassword, setShowPassword] = useState(false);

  const togglePasswordVisibility = () => {
    setShowPassword(!showPassword);
  };

  const onSubmit = async (data) => {
    if (isSubmitting) return;

    // Se demorar mais de 5s (cold start do Render), avisa o usuário uma única vez
    const slowServerTimer = setTimeout(() => {
      toast.info("Conectando ao servidor, isso pode levar alguns segundos...", {
        toastId: "render-cold-start",
      });
    }, 5000);

    try {
      const response = await api.post("/auth/login", data);
      const { token, id, name, userType } = response.data;

      localStorage.setItem(
        "@ConectaPro:user",
        JSON.stringify({ id, name, userType, token })
      );

      toast.dismiss("render-cold-start");
      toast.success(`Bem-vindo(a) de volta, ${name}!`, {
        toastId: "login-success",
      });

      if (userType === "CLIENT") {
        navigate("/dashboard-cliente");
      } else if (userType === "PROFESSIONAL") {
        navigate("/dashboard-profissional");
      } else {
        navigate("/");
      }
    } catch (error) {
      toast.dismiss("render-cold-start");
      console.error("Erro na autenticação:", error);

      let mensagemErro = "E-mail ou senha incorretos.";

      if (error.code === "ECONNABORTED" || error.message?.includes("timeout")) {
        mensagemErro = "O servidor demorou para responder (iniciando). Tente clicar em Entrar novamente.";
      } else if (!error.response) {
        mensagemErro = "Não foi possível conectar ao servidor. Verifique sua conexão ou tente novamente em instantes.";
      } else if (typeof error.response.data === "string" && error.response.data.trim()) {
        mensagemErro = error.response.data;
      } else if (error.response.data?.message) {
        mensagemErro = error.response.data.message;
      }
      toast.error(mensagemErro, { toastId: "login-error" });
    } finally {
      clearTimeout(slowServerTimer);
    }
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <BackButton to="/" label="Voltar" />
        <h2>Login</h2>
        <p>Acesse sua conta para gerenciar seus serviços.</p>

        <form onSubmit={handleSubmit(onSubmit)}>
          <div className="input-group">
            <label>E-mail</label>
            <input
              type="email"
              placeholder="seu@email.com"
              disabled={isSubmitting}
              {...register("email", { required: "O e-mail é obrigatório" })}
            />
          </div>

          <div className="input-group">
            <label>Senha</label>
            <div className="password-input-wrapper">
              <input
                type={showPassword ? "text" : "password"}
                placeholder="********"
                disabled={isSubmitting}
                {...register("password", { required: "A senha é obrigatória" })}
              />
              <button
                type="button"
                className="password-toggle-btn"
                onClick={togglePasswordVisibility}
                disabled={isSubmitting}
                aria-label={showPassword ? "Esconder senha" : "Mostrar senha"}
              >
                {showPassword ? (
                  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"></path>
                    <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"></path>
                    <path d="M6.61 6.61A13.52 13.52 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"></path>
                    <line x1="2" y1="2" x2="22" y2="22"></line>
                  </svg>
                ) : (
                  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"></path>
                    <circle cx="12" cy="12" r="3"></circle>
                  </svg>
                )}
              </button>
            </div>
          </div>

          <div className="login-options">
            <label className="remember-me">
              <input type="checkbox" disabled={isSubmitting} /> Lembrar de mim
            </label>
            <Link to="/esqueceu-senha">Esqueceu a senha?</Link>
          </div>

          <button
            type="submit"
            className="btn-login-submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Entrando..." : "Entrar"}
          </button>
        </form>

        <div className="login-footer">
          <span>
            Ainda não tem conta? <Link to="/cadastro">Cadastre-se</Link>
          </span>
        </div>
      </div>
    </div>
  );
};

export default Login;
