// app/home.tsx
// CODEX: 168 linhas adicionadas e 68 removidas no diff atual; integra o simulador local ao fluxo do motorista. Remover após validação/commit.
import { ouvirToqueNoChat } from "@/Services/push";
import AvaliarPassageiro from "@/components/AvaliarPassageiro";
import AvisosDoChat from "@/components/AvisosDoChat";
import BotaoEmpilharNegociadas from "@/components/BotaoEmpilharNegociadas";
import ChatDaCorrida from "@/components/ChatDaCorrida";
import CorridaEmAndamento from "@/components/CorridaEmAndamento";
import DinheiroRecebido from "@/components/DinheiroRecebido";
import FolhaInferiorMotorista from "@/components/FolhaInferiorMotorista";
import DefinirDestino from "@/components/DefinirDestino";
import GanhoDiario from "@/components/GanhoDiario";
import Map, { ABERTURA_DO_MAPA } from "@/components/Map";
import MenuInferiorMotorista from "@/components/MenuInferiorMotorista";
import NavegacaoAtiva from "@/components/NavegacaoAtiva";
import PerfilPassageiroPublico from "@/components/PerfilPassageiroPublico";
import { usePerfilDoPassageiro } from "@/hooks/usePerfilDoPassageiro";
import {
  AguardandoPagamentoNegocia,
  PropostaEnviadaAviso,
} from "@/components/NegociaMotorista";
import OfertaNegociaMotorista from "@/components/OfertaNegociaMotorista";
import PedidoNovoDestino from "@/components/PedidoNovoDestino";
import PilhaPropostasNegocia from "@/components/PilhaPropostasNegocia";
import RecebendoChamada from "@/components/RecebendoChamada";
import SideMenu from "@/components/SideMenu";
import SolicitacoesCorrida from "@/components/SolicitacoesCorrida";
import SolicitarCorrida from "@/components/SolicitarCorrida";
import TopMenu from "@/components/TopMenu";
import Carregando3D from "@/components/common/Carregando3D";
import { Text } from "@/components/common/Texto";
import SimuladorCorridaMotorista from "@/components/desenvolvimento/SimuladorCorridaMotorista";
import EnviarDocumentoMotorista, {
  type TipoDocumento,
} from "@/components/usuario/EnviarDocumentoMotorista";
import MeusVeiculos from "@/components/usuario/MeusVeiculos";
import { useAuth } from "@/context/AuthProvider";
import { useToast } from "@/context/ToastContext";
import { itensDasAcoes } from "@/domain/acoesNecessarias";
import { proximoPontoDaCorrida } from "@/domain/rotaDaCorrida";
import { useAvaliacaoPendente } from "@/hooks/useAvaliacaoPendente";
import { useCadastroMotorista } from "@/hooks/useCadastroMotorista";
import { ehMinha, useChatDaCorrida } from "@/hooks/useChatDaCorrida";
import {
  type OfertaCorrida,
  useDespachoMotorista,
} from "@/hooks/useDespachoMotorista";
import { useEmpilharNegociadas } from "@/hooks/useEmpilharNegociadas";
import {
  gestosDisponiveis,
  useAceitarPorGesto,
} from "@/hooks/useAceitarPorGesto";
import { useMensagensRapidas } from "@/hooks/useMensagensRapidas";
import { usePermissoesPendentes } from "@/hooks/usePermissoesPendentes";
import { useRotaDaCorrida } from "@/hooks/useRotaDaCorrida";
import { useRotaDaOferta } from "@/hooks/useRotaDaOferta";
import { mapaDeDemonstracao, type Ponto } from "@/domain/dinamica";
import { useMapaDinamico } from "@/hooks/useMapaDinamico";
import {
  CORRIDA_SIMULADA_PARA_AVALIAR,
  useSimuladorCorridaMotorista,
} from "@/hooks/useSimuladorCorridaMotorista";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Animated,
  Dimensions,
  Modal,
  Pressable,
  StyleSheet,
  View,
  useColorScheme,
} from "react-native";
import { Region } from "react-native-maps";
import Reanimated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";

// a câmera nativa não existe no Expo Go: o botão só é carregado fora dele
const BotaoAceitarPorGesto = lazy(
  () => import("@/components/BotaoAceitarPorGesto"),
);

// altura aproximada da folha de corrida, pra rota não ser enquadrada atrás dela
const ALTURA_FOLHA_CORRIDA = 330;
const ALTURA_FOLHA_ESPERA = 340;

export default function Home() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const colorScheme = useColorScheme();
  const [menuVisible, setMenuVisible] = useState(false);
  const [region, setRegion] = useState<Region | null>(null);
  const [destinationModalVisible, setDestinationModalVisible] = useState(false);
  const [solicitacoesCorrida, setSolicitacoesCorrida] = useState(false);
  const simuladorCorrida = useSimuladorCorridaMotorista();
  // regra: com a avaliação na tela (ou sendo verificada) nenhuma chamada toca
  const [semChamadas, setSemChamadas] = useState(false);
  const { empilhar, alternar: alternarEmpilhar } = useEmpilharNegociadas();
  const { ativo: aceitarPorGesto, definir: definirAceitarPorGesto } =
    useAceitarPorGesto();
  const {
    disponivel,
    oferta,
    ofertas,
    expiradas,
    carregandoOfertas,
    corrida,
    chegada,
    espera,
    passageiro,
    grupo,
    posicao,
    precisaLiberacao,
    ocupado,
    alternarDisponibilidade,
    aceitar,
    recusar,
    dispensarChamada,
    propor,
    propostasPendentes,
    propostasNaPilha,
    recarregarOfertas,
    limparExpiradas,
    avancar,
    cancelarCorrida,
    cancelarNaoComparecimento,
    recusarNovas,
    alternarRecusarNovas,
    pedidoNovoDestino,
    respondendoPedido,
    responderNovoDestino,
    ganhoRecebido,
    fecharGanhoRecebido,
  } = useDespachoMotorista(simuladorCorrida.ativa, semChamadas);

  const {
    corrida: corridaParaAvaliar,
    enviando: enviandoAvaliacao,
    verificando: verificandoAvaliacao,
    avaliar,
    bloquear: bloquearPassageiro,
    dispensar: dispensarAvaliacao,
  } = useAvaliacaoPendente(corrida?.id ?? null);
  const bloqueioPorAvaliacao =
    !simuladorCorrida.ativa &&
    (corridaParaAvaliar !== null || verificandoAvaliacao);
  // ajustado já nesta renderização, sem um quadro de atraso
  if (semChamadas !== bloqueioPorAvaliacao)
    setSemChamadas(bloqueioPorAvaliacao);

  const dadosSimulados = simuladorCorrida.dados;
  const corridaExibida = simuladorCorrida.ativa
    ? (dadosSimulados?.corrida ?? null)
    : corrida;
  const ofertaExibida = simuladorCorrida.ativa
    ? (dadosSimulados?.oferta ?? null)
    : bloqueioPorAvaliacao
      ? null
      : oferta;
  const chegadaExibida = simuladorCorrida.ativa
    ? (dadosSimulados?.chegada ?? null)
    : chegada;
  const esperaExibida = simuladorCorrida.ativa
    ? (dadosSimulados?.espera ?? null)
    : espera;
  const passageiroExibido = simuladorCorrida.ativa
    ? (dadosSimulados?.passageiro ?? null)
    : passageiro;
  const posicaoExibida = simuladorCorrida.ativa
    ? (dadosSimulados?.posicao ?? null)
    : posicao;
  const regiaoSimulada =
    simuladorCorrida.ativa && posicaoExibida
      ? {
          ...posicaoExibida,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        }
      : null;
  const ocupadoExibido = simuladorCorrida.ativa ? false : ocupado;
  // a chamada que está tocando: o mapa mostra o trajeto dela acima do card
  const chamadaNoMapa = ofertaExibida !== null && corridaExibida === null;
  const { rota: rotaDaOferta, pontos: pontosDaOferta } = useRotaDaOferta(
    chamadaNoMapa && !simuladorCorrida.ativa ? ofertaExibida : null,
    posicaoExibida,
  );
  const [alturaDaChamada, setAlturaDaChamada] = useState(0);
  // no embarque, a altura medida da folha com as mensagens rápidas
  const [alturaDaEspera, setAlturaDaEspera] = useState(ALTURA_FOLHA_ESPERA);
  // Negocia: o lápis do card abre o valor livre (fica aberto mesmo se a
  // chamada sumir; a corrida continua na lista de Solicitações)
  const [valorLivre, setValorLivre] = useState<OfertaCorrida | null>(null);
  // empilhar desligado: o card amarelo de antes no rodapé (sem chamada na
  // frente); os botões do mapa sobem para não ficarem atrás dele
  const avisoNoRodape =
    !simuladorCorrida.ativa &&
    !empilhar &&
    corridaExibida === null &&
    ofertaExibida === null &&
    propostasPendentes.length > 0;
  const [alturaDoAviso, setAlturaDoAviso] = useState(0);
  // conversa com o passageiro da corrida atual (backend: ChatCorridaController)
  const [chatAberto, setChatAberto] = useState(false);
  // altura do cartão do topo da navegação: os avisos do chat ficam logo abaixo
  const [alturaDoTopo, setAlturaDoTopo] = useState(160);
  const chat = useChatDaCorrida(
    simuladorCorrida.ativa ? null : (corridaExibida?.id ?? null),
    chatAberto,
  );
  // criadas no chat, usadas também no painel do embarque
  const mensagensRapidas = useMensagensRapidas();
  const abrirChat = () => {
    chat.marcarLidas();
    setChatAberto(true);
  };
  // tocar no push de uma mensagem abre a conversa quando a corrida carregar
  const [chatPedidoPeloPush, setChatPedidoPeloPush] = useState<{
    corridaId: number;
    vez: number;
  } | null>(null);
  const pedidoAtendido = useRef(0);
  const abrirChatRef = useRef(abrirChat);
  useEffect(() => {
    abrirChatRef.current = abrirChat;
  });
  useEffect(
    () =>
      ouvirToqueNoChat((corridaId) =>
        setChatPedidoPeloPush((atual) => ({
          corridaId,
          vez: (atual?.vez ?? 0) + 1,
        })),
      ),
    [],
  );
  useEffect(() => {
    if (
      !chatPedidoPeloPush ||
      chatPedidoPeloPush.vez === pedidoAtendido.current
    )
      return;
    if (corridaExibida?.id !== chatPedidoPeloPush.corridaId) return;
    pedidoAtendido.current = chatPedidoPeloPush.vez;
    abrirChatRef.current();
  }, [chatPedidoPeloPush, corridaExibida?.id]);
  const mensagensEnviadas = useMemo(
    () => chat.mensagens.filter(ehMinha).map((item) => item.conteudo),
    [chat.mensagens],
  );
  const disponivelExibido = simuladorCorrida.ativa ? false : disponivel;

  // preço dinâmico: o mapa quente do servidor (também com o motorista
  // desconectado, para ele ver onde vale a pena ligar) ou a demonstração do
  // simulador, centrada onde o mapa estava ao ligar
  const mapaDinamico = useMapaDinamico(
    Boolean(user) && !simuladorCorrida.ativa,
  );
  const [centroDaDemonstracao, setCentroDaDemonstracao] = useState<Ponto>({
    latitude: -8.7023595,
    longitude: -63.8765456,
  });
  const modoDaDemonstracao = simuladorCorrida.dinamicaSimulada;
  const dinamicaExibida = useMemo(
    () =>
      modoDaDemonstracao
        ? mapaDeDemonstracao(centroDaDemonstracao, modoDaDemonstracao)
        : mapaDinamico,
    [modoDaDemonstracao, centroDaDemonstracao, mapaDinamico],
  );

  // a lista de solicitações fecha quando uma corrida começa; sem isso ela
  // continuava "aberta" por baixo e voltava à tela quando a corrida acabava
  useEffect(() => {
    if (corridaExibida === null) return;
    const fechar = setTimeout(() => setSolicitacoesCorrida(false), 0);
    return () => clearTimeout(fechar);
  }, [corridaExibida]);

  const statusNavegacao =
    corridaExibida?.status_corrida === "aceita" ||
    corridaExibida?.status_corrida === "em_andamento"
      ? corridaExibida.status_corrida
      : null;
  const statusComNavegacao = statusNavegacao !== null;
  // no embarque a tela é a do 99: pílula do endereço no topo no lugar do
  // menu e do atalho de ganhos
  const esperandoNoEmbarque =
    corridaExibida?.status_corrida === "motorista_chegou";
  // no embarque, os botões do mapa só aparecem depois das mensagens rápidas
  const [esperandoMensagemNoEmbarque, setEsperandoMensagemNoEmbarque] =
    useState(false);
  // esperando o pagamento do Negocia a tela tem o mesmo formato
  const telaDeEspera =
    esperandoNoEmbarque ||
    corridaExibida?.status_corrida === "aguardando_pagamento";
  const embarqueDaCorrida =
    corridaExibida?.corrida_destinos?.find((ponto) => ponto.tipo === "origem")
      ?.endereco ?? null;
  const proximoPonto = proximoPontoDaCorrida(corridaExibida);
  const { rota: rotaDaCorrida, alvo: alvoDaCorrida } = useRotaDaCorrida(
    statusComNavegacao || simuladorCorrida.ativa ? null : corridaExibida,
    simuladorCorrida.ativa ? null : posicaoExibida,
  );

  // a avaliação vem antes: a tela inicial (menu, folha, topo) e a animação do
  // dinheiro só voltam depois que ela é fechada. Nenhuma chamada toca enquanto
  // ela está na tela.
  const aguardandoAvaliacao =
    (corridaParaAvaliar !== null ||
      verificandoAvaliacao ||
      simuladorCorrida.avaliando) &&
    corridaExibida === null &&
    ofertaExibida === null &&
    !simuladorCorrida.finalizada;
  const encerrarSimulacao = simuladorCorrida.encerrar;

  useEffect(() => {
    if (simuladorCorrida.ativa && (corrida !== null || oferta !== null)) {
      encerrarSimulacao();
    }
  }, [corrida, oferta, simuladorCorrida.ativa, encerrarSimulacao]);

  // ✨ NOVO ESTADO: Armazena a região inicial do usuário (sem o ajuste de offset)
  const userInitialRegion = useRef<Region | null>(null);

  // ✨ NOVO: Estado para armazenar o índice do BottomSheet
  const [bottomSheetIndex, setBottomSheetIndex] = useState<number>(0);
  // aberta, a folha cobre o topo: menu e ganho do dia saem, como no 99
  const folhaAberta =
    bottomSheetIndex === 2 && ofertaExibida === null && corridaExibida === null;
  const [alturaMenuInferior, setAlturaMenuInferior] = useState(0);
  const { cadastro, recarregar: recarregarCadastro } = useCadastroMotorista();
  const permissoes = usePermissoesPendentes();
  const { mostrarToast } = useToast();
  const [veiculosAbertos, setVeiculosAbertos] = useState(false);
  const [envioDocumento, setEnvioDocumento] = useState<TipoDocumento | null>(
    null,
  );
  const [alturaAcoes, setAlturaAcoes] = useState(0);
  // toques no "Conectar" com ação pendente: cada um pisca a faixa da folha em vermelho
  const [avisoBloqueio, setAvisoBloqueio] = useState(0);
  // só estas o servidor recusa ao conectar; veículo em análise e permissão só avisam
  const naoPodeFicarOnline = (cadastro?.acoes_necessarias ?? []).length > 0;
  // online ele já está rodando: a faixa explica por que não dá para conectar
  const acoesNecessarias = disponivelExibido
    ? []
    : itensDasAcoes(cadastro, permissoes.faltando, {
        documento: setEnvioDocumento,
        veiculos: () => setVeiculosAbertos(true),
        permissoes: () => void permissoes.ativar(),
      });
  const fecharVeiculos = () => {
    setVeiculosAbertos(false);
    void recarregarCadastro();
  };

  // a gestão pode reprovar um documento com o app aberto na home
  useEffect(() => {
    if (disponivelExibido) return;

    const intervalo = setInterval(() => void recarregarCadastro(), 30000);
    return () => clearInterval(intervalo);
  }, [disponivelExibido, recarregarCadastro]);
  const bottomSheetAnimatedIndex = useSharedValue(0);
  // onde está o topo da folha agora: os botões do mapa acompanham
  const posicaoDaFolha = useSharedValue(Dimensions.get("window").height);
  // arrastando a folha para cima, menu e ganho somem antes de o card "Recursos" descer
  const comFolha = ofertaExibida === null && corridaExibida === null;
  const topoDoMapa = useAnimatedStyle(() => ({
    opacity: comFolha
      ? interpolate(bottomSheetAnimatedIndex.get(), [1.4, 1.7], [1, 0], "clamp")
      : 1,
  }));

  // ✨ NOVO: Estado do modal de ganhos foi elevado para cá
  const [ganhoModalVisivel, setGanhoModalVisivel] = useState(false);
  const [destinoAberto, setDestinoAberto] = useState(false);
  // perfil público do passageiro (toque na foto ou avatar dele, depois do embarque)
  const [perfilPassageiroAberto, setPerfilPassageiroAberto] = useState(false);
  const perfilDoPassageiro = usePerfilDoPassageiro(
    corridaExibida?.id ?? null,
    perfilPassageiroAberto && !simuladorCorrida.ativa,
  );

  const drawerWidth = Math.round(Dimensions.get("window").width * 0.78);
  const [translateX] = useState(() => new Animated.Value(-drawerWidth));

  useEffect(() => {
    Animated.timing(translateX, {
      toValue: menuVisible ? 0 : -drawerWidth,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [menuVisible, drawerWidth, translateX]);

  // 🔹 Função para fechar o menu
  // pelo menu ele envia documentos e mexe nos veículos: volta com as ações em dia
  const closeMenu = useCallback(() => {
    setMenuVisible(false);
    void recarregarCadastro();
  }, [recarregarCadastro]);

  // ✨ NOVA FUNÇÃO: Coordena abertura do menu e fechamento do modal
  const handleMenuOpen = () => {
    if (ganhoModalVisivel) {
      // Pequeno delay para deixar a animação do modal acontecer antes do SideMenu
      setMenuVisible(true);
      setGanhoModalVisivel(false);
      // setTimeout(() => setGanhoModalVisivel(false), 500); // mesmo tempo da animação
      return;
    }
    setMenuVisible(true);
  };

  // 🔹 Redirecionar para login se não estiver autenticado
  // cadastro ainda em análise não opera: volta para a esteira de liberação
  useEffect(() => {
    if (precisaLiberacao) {
      router.replace("/liberacao");
    }
  }, [precisaLiberacao, router]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace("/login");
    }
  }, [user, authLoading, router]);

  const handleUserLocationFound = useCallback((userRegion: Region) => {
    userInitialRegion.current = {
      ...userRegion,
      latitudeDelta: ABERTURA_DO_MAPA,
      longitudeDelta: ABERTURA_DO_MAPA,
    };

    const adjustedRegion: Region = {
      ...userRegion,
      latitude: userRegion.latitude,
      latitudeDelta: ABERTURA_DO_MAPA,
      longitudeDelta: ABERTURA_DO_MAPA,
    };
    setRegion(adjustedRegion);
  }, []);

  const onChangeBottomSheetMotorista = useCallback((index: number) => {
    setBottomSheetIndex(index);
    if (!userInitialRegion.current) {
      return;
    }
  }, []);

  // 🔹 Mostrar loading enquanto verifica autenticação
  if (authLoading) {
    return (
      <View style={styles.loadingContainer}>
        <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
        <Carregando3D tamanho={56} cor="#FFB800" />
        <Text style={styles.loadingText}>Verificando autenticação...</Text>
      </View>
    );
  }

  // a caminho da liberação: o mapa não pode aparecer nem por um instante
  if (precisaLiberacao) return <View style={styles.aCaminhoDaLiberacao} />;

  if (!user) {
    return null;
  }

  return (
    <View style={styles.container}>
      {/* <StatusBar style={colorScheme === "dark" ? "light" : "dark"} /> */}

      {/* 🔹 Mapa com ajuste de posicionamento */}
      {!statusComNavegacao && (
        <Map
          region={regiaoSimulada ?? region}
          dinamica={dinamicaExibida}
          // em corrida ou com chamada tocando o mapa de calor não aparece
          ocultarCalor={corridaExibida !== null || chamadaNoMapa}
          onRegionChange={simuladorCorrida.ativa ? () => undefined : setRegion}
          onUserLocationFound={
            simuladorCorrida.ativa ? undefined : handleUserLocationFound
          }
          bottomSheetIndex={bottomSheetIndex}
          indiceFolhaAnimado={bottomSheetAnimatedIndex}
          posicaoFolhaAnimada={posicaoDaFolha}
          alturaMinimaRodape={
            corridaExibida === null
              ? alturaMenuInferior +
                alturaAcoes +
                (avisoNoRodape ? alturaDoAviso + 12 : 0)
              : 0
          }
          isGanhoModalVisible={ganhoModalVisivel}
          // já no embarque não há o que traçar: a rota de poucos metros
          // dava a volta no quarteirão por causa da mão da rua
          rota={
            chamadaNoMapa
              ? rotaDaOferta
              : corridaExibida?.status_corrida === "motorista_chegou"
                ? []
                : rotaDaCorrida
          }
          alvo={chamadaNoMapa ? null : alvoDaCorrida}
          alvoEhDestino={false}
          marcadores={chamadaNoMapa ? pontosDaOferta : []}
          ocultarBotoes={esperandoNoEmbarque && esperandoMensagemNoEmbarque}
          alturaFolha={
            telaDeEspera
              ? alturaDaEspera
              : chamadaNoMapa
                ? alturaDaChamada
                : corridaExibida === null
                  ? 0
                  : ALTURA_FOLHA_CORRIDA
          }
          botaoAcima={
            // os atalhos de cima só aparecem com o motorista conectado
            corridaExibida === null &&
            !chamadaNoMapa &&
            !aguardandoAvaliacao &&
            disponivelExibido ? (
              <>
                {gestosDisponiveis ? (
                  <Suspense fallback={null}>
                    <BotaoAceitarPorGesto
                      ativo={aceitarPorGesto}
                      onDefinir={definirAceitarPorGesto}
                    />
                  </Suspense>
                ) : null}
                <BotaoEmpilharNegociadas
                  ativo={empilhar}
                  onAlternar={alternarEmpilhar}
                />
              </>
            ) : undefined
          }
        />
      )}

      {corridaExibida !== null && statusNavegacao !== null && (
        <NavegacaoAtiva
          status={statusNavegacao}
          codigoCorrida={corridaExibida.codigo_corrida}
          alvo={proximoPonto?.coordenada ?? null}
          enderecoAlvo={proximoPonto?.endereco}
          tipoAlvo={proximoPonto?.tipo}
          totalParadas={proximoPonto?.totalParadas}
          paradasPendentes={proximoPonto?.paradasPendentes}
          categoria={
            grupo && !simuladorCorrida.ativa
              ? "Compartilhada"
              : (corridaExibida.produto?.nome ?? null)
          }
          recusarNovas={recusarNovas}
          onAlternarRecusarNovas={
            simuladorCorrida.ativa ? () => undefined : alternarRecusarNovas
          }
          passageiro={passageiroExibido}
          origem={
            corridaExibida.corrida_destinos?.find(
              (destino) => destino.tipo === "origem",
            )?.endereco
          }
          destino={
            corridaExibida.corrida_destinos?.find(
              (destino) => destino.tipo === "destino",
            )?.endereco
          }
          metodoPagamento={
            corridaExibida.corrida_financeiro?.metodo_pagamento ?? null
          }
          distanciaTotalKm={
            corridaExibida.distancia_total != null
              ? Number(corridaExibida.distancia_total)
              : null
          }
          minutos={chegadaExibida?.minutos ?? null}
          distanciaKm={chegadaExibida?.distancia_km ?? null}
          ocupado={ocupadoExibido}
          posicaoSimulada={simuladorCorrida.ativa ? posicaoExibida : null}
          rotaSimulada={
            simuladorCorrida.ativa
              ? (dadosSimulados?.rotaNavegacao ?? null)
              : null
          }
          onAvancar={
            simuladorCorrida.ativa ? simuladorCorrida.avancar : avancar
          }
          onCancelar={
            simuladorCorrida.ativa ? simuladorCorrida.cancelar : cancelarCorrida
          }
          chatNaoLidas={chat.naoLidas}
          onAbrirChat={simuladorCorrida.ativa ? undefined : abrirChat}
          onAbrirPerfilPassageiro={() => setPerfilPassageiroAberto(true)}
          paradasDoGrupo={simuladorCorrida.ativa ? null : grupo?.paradas}
          mensagensEnviadas={mensagensEnviadas}
          mensagensRapidas={mensagensRapidas.daEtapa("aceita")}
          onEnviarMensagem={
            simuladorCorrida.ativa || !chat.podeEnviar ? undefined : chat.enviar
          }
          onAlturaDoTopo={setAlturaDoTopo}
        />
      )}

      {corridaExibida?.status_corrida === "motorista_chegou" && (
        <CorridaEmAndamento
          origem={
            corridaExibida.corrida_destinos?.find((d) => d.tipo === "origem")
              ?.endereco
          }
          destino={
            corridaExibida.corrida_destinos?.find((d) => d.tipo === "destino")
              ?.endereco
          }
          categoria={corridaExibida.produto?.nome ?? null}
          passageiro={passageiroExibido}
          ocupado={ocupadoExibido}
          espera={esperaExibida}
          recusarNovas={recusarNovas}
          onAvancar={
            simuladorCorrida.ativa ? simuladorCorrida.avancar : avancar
          }
          onCancelar={
            simuladorCorrida.ativa ? simuladorCorrida.cancelar : cancelarCorrida
          }
          onCancelarNaoComparecimento={
            simuladorCorrida.ativa
              ? simuladorCorrida.cancelar
              : cancelarNaoComparecimento
          }
          onAlternarRecusarNovas={
            simuladorCorrida.ativa ? () => undefined : alternarRecusarNovas
          }
          chatNaoLidas={chat.naoLidas}
          onAbrirChat={simuladorCorrida.ativa ? undefined : abrirChat}
          onAbrirPerfilPassageiro={() => setPerfilPassageiroAberto(true)}
          mensagensEnviadas={mensagensEnviadas}
          mensagensRapidas={mensagensRapidas.daEtapa("motorista_chegou")}
          onEnviarMensagem={
            simuladorCorrida.ativa || !chat.podeEnviar ? undefined : chat.enviar
          }
          onAlturaDoTopo={setAlturaDoTopo}
          onAlturaChange={setAlturaDaEspera}
          onEsperandoMensagemChange={setEsperandoMensagemNoEmbarque}
          esperaMinimaAusenciaS={
            grupo && !simuladorCorrida.ativa
              ? grupo.espera_embarque_segundos
              : undefined
          }
          rotuloIniciar={
            grupo && !simuladorCorrida.ativa
              ? `${passageiroExibido?.nome ?? "Passageiro"} embarcou`
              : undefined
          }
          paradasDoGrupo={simuladorCorrida.ativa ? null : grupo?.paradas}
        />
      )}

      {/* com uma chamada tocando, a avaliação sai da frente e volta depois */}
      {corridaParaAvaliar !== null &&
        corridaExibida === null &&
        ofertaExibida === null &&
        !simuladorCorrida.finalizada && (
          <AvaliarPassageiro
            corrida={corridaParaAvaliar}
            enviando={enviandoAvaliacao}
            onAvaliar={avaliar}
            onBloquear={bloquearPassageiro}
            onDispensar={dispensarAvaliacao}
          />
        )}

      {/* simulador: a tela de avaliar o passageiro com uma corrida fictícia */}
      {simuladorCorrida.avaliando && (
        <AvaliarPassageiro
          corrida={CORRIDA_SIMULADA_PARA_AVALIAR}
          enviando={false}
          onAvaliar={(nota, elogios) => {
            simuladorCorrida.encerrarAvaliacao();
            mostrarToast({
              tipo: "info",
              titulo: "Avaliação simulada",
              mensagem: `${nota} estrela(s)${
                elogios.length > 0 ? ` e ${elogios.length} selo(s)` : ""
              }. Nada foi enviado.`,
              chave: "simulacao:avaliacao",
            });
          }}
          onBloquear={async () => {
            mostrarToast({
              tipo: "info",
              titulo: "Bloqueio simulado",
              mensagem: "O passageiro fictício não foi bloqueado de verdade.",
              chave: "simulacao:bloqueio",
            });

            return true;
          }}
          onDispensar={simuladorCorrida.encerrarAvaliacao}
        />
      )}

      {/* perfil público do passageiro: a corrida em andamento, fora do embarque */}
      <PerfilPassageiroPublico
        visible={perfilPassageiroAberto && corridaExibida !== null}
        onClose={() => setPerfilPassageiroAberto(false)}
        perfil={perfilDoPassageiro.perfil}
        carregando={perfilDoPassageiro.carregando}
        erro={perfilDoPassageiro.erro || simuladorCorrida.ativa}
      />

      {/* a animação do dinheiro só aparece depois da avaliação */}
      {ganhoRecebido !== null && !aguardandoAvaliacao && (
        <DinheiroRecebido
          key={ganhoRecebido.corridaId}
          valor={ganhoRecebido.valor}
          onFim={fecharGanhoRecebido}
        />
      )}

      {/* Negocia: propostas esperando o passageiro, no topo; a chamada da vez
          continua chegando embaixo */}
      {!simuladorCorrida.ativa &&
        empilhar &&
        corridaExibida === null &&
        propostasNaPilha.length > 0 && (
          <PilhaPropostasNegocia
            propostas={propostasNaPilha}
            chamadaNaTela={ofertaExibida !== null}
          />
        )}

      {avisoNoRodape && !aguardandoAvaliacao && (
        <PropostaEnviadaAviso
          valorMotorista={
            propostasPendentes[0].minha_proposta?.valor_motorista ?? null
          }
          vencimento={
            propostasPendentes[0].minha_proposta?.vence_em_local ??
            (propostasPendentes[0].minha_proposta?.expira_em
              ? new Date(
                  propostasPendentes[0].minha_proposta.expira_em,
                ).getTime()
              : null)
          }
          outras={propostasPendentes.length - 1}
          distanciaDoRodape={alturaMenuInferior}
          onAlturaChange={setAlturaDoAviso}
        />
      )}

      {ofertaExibida !== null && corridaExibida === null && (
        <RecebendoChamada
          key={ofertaExibida.corrida_id}
          duracaoMs={
            ofertaExibida.chamada_segundos
              ? ofertaExibida.chamada_segundos * 1000
              : undefined
          }
          valor={ofertaExibida.valor_motorista}
          dinamico={ofertaExibida.dinamico}
          taxaDeslocamento={ofertaExibida.taxa_deslocamento}
          nivelPassageiro={ofertaExibida.passageiro_nivel}
          distanciaAteOrigem={ofertaExibida.distancia_ate_origem_km}
          distanciaDaCorrida={ofertaExibida.distancia_corrida_km}
          origem={ofertaExibida.origem}
          destino={ofertaExibida.destino}
          paradas={ofertaExibida.paradas}
          paraOutraPessoa={ofertaExibida.para_outra_pessoa}
          categoria={ofertaExibida.categoria}
          metodoPagamento={ofertaExibida.metodo_pagamento}
          negociavel={
            !simuladorCorrida.ativa && ofertaExibida.negociavel === true
          }
          onPropor={(valorMotorista) =>
            void propor(ofertaExibida.corrida_id, valorMotorista)
          }
          onExpirar={
            !simuladorCorrida.ativa && ofertaExibida.negociavel === true
              ? () => dispensarChamada(ofertaExibida.corrida_id)
              : undefined
          }
          notaPassageiro={ofertaExibida.passageiro_nota}
          corridasPassageiro={ofertaExibida.passageiro_corridas}
          passageiroNovo={ofertaExibida.passageiro_novo}
          compartilhada={ofertaExibida.compartilhada}
          onAceitar={
            simuladorCorrida.ativa ? simuladorCorrida.aceitar : aceitar
          }
          onRecusar={
            simuladorCorrida.ativa ? simuladorCorrida.recusar : recusar
          }
          onEditarValor={
            !simuladorCorrida.ativa && ofertaExibida.negociavel === true
              ? () => setValorLivre(ofertaExibida)
              : undefined
          }
          onAlturaChange={setAlturaDaChamada}
          aceitarPorGesto={gestosDisponiveis && aceitarPorGesto}
        />
      )}

      {!chatAberto && corridaExibida !== null && (
        <AvisosDoChat
          corridaId={chat.corridaId}
          recebidas={chat.recebidasNaoLidas}
          carregada={chat.carregada}
          onAbrir={abrirChat}
          onResponder={(texto) => void chat.enviar(texto)}
          // logo abaixo da pílula do embarque ou do cartão de manobra
          distanciaDoTopo={alturaDoTopo + 10}
        />
      )}

      <ChatDaCorrida
        visible={chatAberto && corridaExibida !== null}
        onClose={() => {
          chat.marcarLidas();
          setChatAberto(false);
        }}
        nomeDoOutro={passageiroExibido?.nome ?? "Passageiro"}
        mensagens={chat.mensagens}
        podeEnviar={chat.podeEnviar}
        onEnviar={(texto) => void chat.enviar(texto)}
        onReenviar={(mensagem) => void chat.reenviar(mensagem)}
        etapa={corridaExibida?.status_corrida}
        mensagensRapidas={mensagensRapidas}
      />

      <OfertaNegociaMotorista
        oferta={valorLivre}
        ocupado={ocupadoExibido}
        onClose={() => setValorLivre(null)}
        onConfirmar={async (corridaId, valorMotorista) => {
          setValorLivre(null);
          await propor(corridaId, valorMotorista);
        }}
      />

      {!aguardandoAvaliacao && (
        <Reanimated.View
          pointerEvents="box-none"
          style={[styles.topoDoMapa, topoDoMapa]}
        >
          <GanhoDiario
            visible={ganhoModalVisivel}
            setVisible={setGanhoModalVisivel}
            corridaAtivaId={corridaExibida?.id ?? null}
            ocultarAtalho={telaDeEspera || chamadaNoMapa || folhaAberta}
            segurarValor={ganhoRecebido !== null}
            ganhoDaCorrida={ganhoRecebido?.valor ?? null}
          />
          {/* com a chamada na tela o topo fica livre, como no 99 */}
          {!statusComNavegacao &&
            !telaDeEspera &&
            !chamadaNoMapa &&
            !folhaAberta && (
              <TopMenu
                onMenuPress={handleMenuOpen}
                onBuscarPress={() => setDestinoAberto(true)}
              />
            )}
        </Reanimated.View>
      )}

      <DefinirDestino
        visible={destinoAberto}
        onClose={() => setDestinoAberto(false)}
      />

      {/* Backdrop para SideMenu */}
      {menuVisible && <Pressable style={styles.backdrop} onPress={closeMenu} />}

      {/* Side Menu - zIndex menor */}
      <SideMenu
        visible={menuVisible}
        onClose={closeMenu}
        drawerWidth={280}
        disponivel={disponivelExibido}
        emCorrida={corridaExibida !== null}
        onAlternarDisponibilidade={alternarDisponibilidade}
      />

      <Modal
        visible={veiculosAbertos}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={fecharVeiculos}
      >
        <MeusVeiculos
          visible={veiculosAbertos}
          onClose={fecharVeiculos}
          disponivel={disponivelExibido}
          emCorrida={corridaExibida !== null}
        />
      </Modal>

      {envioDocumento && (
        <EnviarDocumentoMotorista
          tipoInicial={envioDocumento}
          tipos={[envioDocumento]}
          onClose={() => setEnvioDocumento(null)}
          onEnviado={(tipo) => {
            setEnvioDocumento(null);
            void recarregarCadastro();
            mostrarToast({
              tipo: "success",
              icone: "document-text",
              translucido: true,
              titulo: "Documento enviado para análise",
              chave: `documento-enviado:${tipo}`,
            });
          }}
        />
      )}

      {/* FolhaInferior */}
      {ofertaExibida === null &&
        corridaExibida === null &&
        !aguardandoAvaliacao && (
          <>
            {menuVisible && (
              <Pressable style={styles.backdrop} onPress={closeMenu} />
            )}

            <FolhaInferiorMotorista
              onSheetChange={onChangeBottomSheetMotorista}
              indiceAnimado={bottomSheetAnimatedIndex}
              posicaoAnimada={posicaoDaFolha}
              alturaMenuInferior={alturaMenuInferior}
              aviso={avisoBloqueio}
              acoes={acoesNecessarias}
              onAlturaAcoes={setAlturaAcoes}
              // card esperando o passageiro na tela: a folha fica recolhida e travada
              travada={
                !simuladorCorrida.ativa &&
                empilhar &&
                propostasNaPilha.length > 0
              }
            />

            <SolicitarCorrida
              visible={destinationModalVisible}
              onClose={() => setDestinationModalVisible(false)}
            />

            <SolicitacoesCorrida
              visible={solicitacoesCorrida}
              onClose={() => setSolicitacoesCorrida(false)}
              disponivel={disponivelExibido}
              carregando={carregandoOfertas}
              ofertas={ofertas}
              expiradas={expiradas}
              ocupado={ocupadoExibido}
              onAtualizar={recarregarOfertas}
              onLimparExpiradas={limparExpiradas}
              // a tela só fecha quando a corrida começa (efeito acima): se
              // outro motorista levou, o card fica avisando que expirou
              onAceitar={(corridaId) => void aceitar(corridaId)}
              onPropor={(corridaId, valorMotorista) =>
                propor(corridaId, valorMotorista)
              }
              onRecusar={(corridaId) => recusar(corridaId)}
            />

            <MenuInferiorMotorista
              setSolicitacoesCorrida={() => setSolicitacoesCorrida(true)}
              disponivel={disponivelExibido}
              emCorrida={corridaExibida !== null}
              ocupado={ocupadoExibido}
              comPendencias={naoPodeFicarOnline}
              onConectarBloqueado={() =>
                setAvisoBloqueio((toques) => toques + 1)
              }
              onAlternarDisponibilidade={alternarDisponibilidade}
              onAlturaChange={setAlturaMenuInferior}
            />
          </>
        )}

      {corridaExibida?.status_corrida === "aguardando_pagamento" && (
        <AguardandoPagamentoNegocia
          valorMotorista={corridaExibida.corrida_financeiro?.valor_motorista}
          metodoPagamento={corridaExibida.metodo_pagamento}
          origem={
            corridaExibida.corrida_destinos?.find((d) => d.tipo === "origem")
              ?.endereco
          }
          passageiro={passageiroExibido}
          aceitaEm={corridaExibida.tempo_aceite}
          pagamentoExpiraEm={corridaExibida.pagamento_expira_em}
        />
      )}

      <PedidoNovoDestino
        pedido={simuladorCorrida.ativa ? null : pedidoNovoDestino}
        origem={embarqueDaCorrida}
        paradasFeitas={
          corridaExibida?.corrida_destinos?.filter(
            (ponto) => ponto.tipo === "parada" && ponto.concluida_em,
          ).length ?? 0
        }
        respondendo={respondendoPedido}
        onResponder={(aceitar) => void responderNovoDestino(aceitar)}
      />

      <SimuladorCorridaMotorista
        ativa={simuladorCorrida.ativa}
        etapa={simuladorCorrida.etapa}
        finalizada={simuladorCorrida.finalizada}
        bloqueado={corrida !== null || oferta !== null}
        onIniciar={simuladorCorrida.iniciar}
        restantes={simuladorCorrida.restantes}
        onReceberVarias={simuladorCorrida.receberVarias}
        onSelecionarEtapa={simuladorCorrida.selecionarEtapa}
        onFinalizar={simuladorCorrida.finalizar}
        onEncerrar={simuladorCorrida.encerrar}
        onAvaliarPassageiro={simuladorCorrida.avaliarPassageiro}
        dinamicaSimulada={simuladorCorrida.dinamicaSimulada}
        onSimularDinamica={(modo) => {
          if (region) {
            setCentroDaDemonstracao({
              latitude: region.latitude,
              longitude: region.longitude,
            });
          }
          simuladorCorrida.simularDinamica(modo);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topoDoMapa: { position: "absolute", inset: 0, zIndex: 10 },
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.28)",
    zIndex: 18, // zIndex para o backdrop do SideMenu
  },
  aCaminhoDaLiberacao: { flex: 1, backgroundColor: "#FFF" },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#0D0D0D",
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: "#666",
  },
});
