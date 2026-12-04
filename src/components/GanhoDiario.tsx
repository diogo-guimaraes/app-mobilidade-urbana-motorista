import { Text } from "@/components/common/Texto";
import { useTema } from "@/theme/tema";
import { useAuth } from "@/context/AuthProvider";
import { formatarValorHistorico as reais } from "@/domain/historicoCorridas";
import {
  useHistoricoCorridas,
  type ItemHistorico,
} from "@/hooks/useHistoricoCorridas";
import { useModalAnimation } from "@/hooks/useModalAnimation";
import { api } from "@/Services/api";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import CentralGanhos from "./CentralGanhos";
import EditarPainelGanhos from "./EditarPainelGanhos";
import { AZUL_DE_DESTAQUE } from "@/theme/azul";
import HistoricoCorridas from "./HistoricoCorridas";
import ObjetivoSemanal from "./ObjetivoSemanal";
import SeusGanhos, { type PeriodoGanhos } from "./SeusGanhos";
import ValorRolante from "./ValorRolante";

interface GanhoDiarioProps {
  visible: boolean;
  setVisible: (visible: boolean) => void;
  corridaAtivaId: number | null;
  ocultarAtalho?: boolean;
  // enquanto o "Ganho da corrida" não terminou, o valor do dia não muda; ao
  // terminar, os números rolam até o valor novo
  segurarValor?: boolean;
  // o valor do "Ganho da corrida": entra na conta assim que ele termina, sem
  // esperar o histórico chegar do servidor
  ganhoDaCorrida?: number | null;
}

// o último valor mostrado sobrevive à tela de avaliação (o painel sai do ar
// durante ela): é dele que os números partem quando a corrida entra na conta
let ultimoTotalMostrado: number | null = null;

const valorNumerico = (valor: string) => {
  const normalizado = valor
    .replace(/[^0-9,.-]/g, "")
    .replace(/\./g, "")
    .replace(",", ".");
  const numero = Number(normalizado);
  return Number.isFinite(numero) ? numero : 0;
};

const soma = (itens: ItemHistorico[], campo: (item: ItemHistorico) => string) =>
  itens.reduce((total, item) => total + valorNumerico(campo(item)), 0);

// "dd/mm/aaaa" do histórico; "—" vira data inválida e fica fora da semana
const paraData = (texto: string) => {
  const [dia, mes, ano] = texto.split("/").map(Number);
  return new Date(ano, mes - 1, dia);
};

// o que o motorista pode pôr no painel, na ordem da tela "Editar Painel"
const ROTULOS_PAINEL: Record<string, string> = {
  ultima: "Valor da última corrida",
  semana: "Ganhos desta semana",
  porCorridaSemana: "Por corrida (semana)",
  porCorridaHoje: "Por corrida (hoje)",
  corridasSemana: "Corridas (semana)",
  porKmHoje: "Por km (hoje)",
  porKmSemana: "Por km (semana)",
  taxaSemana: "Taxa da plataforma (semana)",
  dinheiroSemana: "Pagos em dinheiro (semana)",
  appSemana: "Pagos no app (semana)",
  saldo: "Saldo",
};
const FIXOS_PAINEL = ["ultima", "semana"];
const MAXIMO_PAINEL = 6;
const PADRAO_PAINEL = [
  "ultima",
  "semana",
  "porCorridaSemana",
  "taxaSemana",
  "corridasSemana",
  "porKmHoje",
];

// os fixos sempre primeiro; ids desconhecidos ou repetidos saem; no máximo 6
const normalizarPainel = (ids: unknown): string[] => {
  const escolhidos = Array.isArray(ids)
    ? ids.filter(
        (id): id is string =>
          typeof id === "string" &&
          id in ROTULOS_PAINEL &&
          !FIXOS_PAINEL.includes(id),
      )
    : [];
  return [...FIXOS_PAINEL, ...new Set(escolhidos)].slice(0, MAXIMO_PAINEL);
};

export default function GanhoDiario({
  visible,
  setVisible,
  corridaAtivaId,
  ocultarAtalho = false,
  segurarValor = false,
  ganhoDaCorrida = null,
}: GanhoDiarioProps) {
  const insets = useSafeAreaInsets();
  const { escuro, cores } = useTema();
  const [mostrarValor, setMostrarValor] = useState(true);
  const [historicoVisivel, setHistoricoVisivel] = useState(false);
  const [centralVisivel, setCentralVisivel] = useState(false);
  const [objetivoVisivel, setObjetivoVisivel] = useState(false);
  // aba em que "Seus ganhos" abre; null = fechado
  const [seusGanhos, setSeusGanhos] = useState<PeriodoGanhos | null>(null);
  const [meta, setMeta] = useState<number | null>(null);
  const [editarVisivel, setEditarVisivel] = useState(false);
  const [selecionados, setSelecionados] = useState(PADRAO_PAINEL);
  const [saldo, setSaldo] = useState(0);
  const { user } = useAuth();
  // ponytail: a meta e os itens do painel ficam só no aparelho; em outro
  // celular o motorista escolhe de novo. Para seguir a conta, guardar no backend
  const chaveMeta = user ? `@meta_ganhos_semanal:${user.id}` : null;
  const chavePainel = user ? `@painel_ganhos:${user.id}` : null;
  const { itens, erro, recarregar, carregando } = useHistoricoCorridas(true);
  const corridaAnterior = useRef(corridaAtivaId);
  const hoje = new Date().toLocaleDateString("pt-BR");
  // o painel fica montado fora da tela e desce do topo ao abrir
  const { slideAnim, overlayOpacity, closeAnimation } = useModalAnimation(
    visible,
    { slideFrom: "top", duration: 200, overlayDuration: 300 },
  );

  useEffect(() => {
    if (!visible) closeAnimation(() => {});
  }, [visible, closeAnimation]);

  // puxar a alça para cima fecha o painel: ele acompanha o dedo e, soltando
  // depois de uma boa puxada (ou com um arremesso), sobe e fecha; senão volta
  const setVisibleRef = useRef(setVisible);
  useEffect(() => {
    setVisibleRef.current = setVisible;
  }, [setVisible]);
  // O responder só lê a ref quando o gesto termina, nunca durante a renderização.
  // eslint-disable-next-line react-hooks/refs
  const [puxarAlca] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gesto) =>
        gesto.dy < -4 && Math.abs(gesto.dy) > Math.abs(gesto.dx),
      onPanResponderMove: (_, gesto) => {
        slideAnim.setValue(Math.min(gesto.dy, 0));
      },
      onPanResponderRelease: (_, gesto) => {
        if (gesto.dy < -60 || gesto.vy < -0.6) {
          setVisibleRef.current(false);
          return;
        }

        Animated.spring(slideAnim, {
          toValue: 0,
          useNativeDriver: true,
          bounciness: 0,
        }).start();
      },
      onPanResponderTerminate: () => {
        Animated.spring(slideAnim, {
          toValue: 0,
          useNativeDriver: true,
          bounciness: 0,
        }).start();
      },
    }),
  );

  // chamada na tela ou folha aberta escondem o atalho: o painel fecha junto
  useEffect(() => {
    if (ocultarAtalho) setVisible(false);
  }, [ocultarAtalho, setVisible]);

  useEffect(() => {
    if (!chaveMeta) return;
    AsyncStorage.getItem(chaveMeta)
      .then((salva) => setMeta(salva ? Number(salva) : null))
      .catch(() => setMeta(null));
  }, [chaveMeta]);

  useEffect(() => {
    if (!chavePainel) return;
    AsyncStorage.getItem(chavePainel)
      .then((salvo) =>
        setSelecionados(
          salvo ? normalizarPainel(JSON.parse(salvo)) : PADRAO_PAINEL,
        ),
      )
      .catch(() => setSelecionados(PADRAO_PAINEL));
  }, [chavePainel]);

  const salvarPainel = (ids: string[]) => {
    const painelNovo = normalizarPainel(ids);
    setSelecionados(painelNovo);
    if (chavePainel) {
      AsyncStorage.setItem(chavePainel, JSON.stringify(painelNovo)).catch(
        () => {},
      );
    }
  };

  const salvarMeta = (texto: string) => {
    const valor = valorNumerico(texto);
    if (!chaveMeta || valor <= 0) return;
    setMeta(valor);
    AsyncStorage.setItem(chaveMeta, String(valor)).catch(() => {});
  };

  useEffect(() => {
    if (corridaAnterior.current !== null && corridaAtivaId === null) {
      void recarregar();
    }
    corridaAnterior.current = corridaAtivaId;
  }, [corridaAtivaId, recarregar]);

  const totalHoje = useMemo(
    () =>
      itens
        .filter(
          (item) => item.date === hoje && (item.isFinalized || item.isNoShow),
        )
        .reduce((total, item) => total + valorNumerico(item.driverEarned), 0),
    [hoje, itens],
  );

  // ponytail: conta só a 1ª página do histórico (50 corridas); se a semana
  // passar disso, somar no backend em /motorista/me/ganhos
  const painel = useMemo(() => {
    const agora = new Date();
    const inicioSemana = new Date(
      agora.getFullYear(),
      agora.getMonth(),
      agora.getDate() - ((agora.getDay() + 6) % 7),
    );
    const comGanho = itens.filter((item) => item.isFinalized || item.isNoShow);
    const inicioSemanaPassada = new Date(
      inicioSemana.getFullYear(),
      inicioSemana.getMonth(),
      inicioSemana.getDate() - 7,
    );
    const daSemana = comGanho.filter(
      (item) => paraData(item.date) >= inicioSemana,
    );
    const daSemanaPassada = comGanho.filter((item) => {
      const data = paraData(item.date);
      return data >= inicioSemanaPassada && data < inicioSemana;
    });
    const ganhosSemana = soma(daSemana, (item) => item.driverEarned);
    const corridasSemana = daSemana.filter((item) => item.isFinalized);
    const corridasHoje = comGanho.filter(
      (item) => item.isFinalized && item.date === hoje,
    );
    const pagoSemana = soma(corridasSemana, (item) => item.passengerPaid);
    const kmHoje = soma(corridasHoje, (item) => item.distance);
    const kmSemana = soma(corridasSemana, (item) => item.distance);
    const ganhou = (item: ItemHistorico) => item.driverEarned;

    return {
      // sem corrida, cada valor mostra zero em vez de traço
      ultima: reais(
        valorNumerico(
          comGanho.find((item) => item.isFinalized)?.driverEarned ?? "",
        ),
      ),
      ganhosSemana,
      ganhosSemanaPassada: soma(daSemanaPassada, (item) => item.driverEarned),
      semana: reais(ganhosSemana),
      porCorrida: reais(
        corridasSemana.length
          ? soma(corridasSemana, (item) => item.driverEarned) /
              corridasSemana.length
          : 0,
      ),
      corridas: String(corridasSemana.length),
      taxa: `${
        pagoSemana > 0
          ? Math.round(
              (soma(corridasSemana, (item) => item.platformFee) / pagoSemana) *
                100,
            )
          : 0
      }%`,
      porKm: reais(
        kmHoje > 0
          ? soma(corridasHoje, (item) => item.driverEarned) / kmHoje
          : 0,
      ),
      porCorridaHoje: reais(
        corridasHoje.length
          ? soma(corridasHoje, ganhou) / corridasHoje.length
          : 0,
      ),
      porKmSemana: reais(
        kmSemana > 0 ? soma(corridasSemana, ganhou) / kmSemana : 0,
      ),
      dinheiroSemana: reais(
        soma(
          daSemana.filter((item) => item.paymentMethod === "cash"),
          ganhou,
        ),
      ),
      appSemana: reais(
        soma(
          daSemana.filter((item) => item.paymentMethod === "app"),
          ganhou,
        ),
      ),
    };
  }, [hoje, itens]);

  // o valor que aparece no atalho: só acompanha o total depois do "Ganho da
  // corrida" e, nesse caso, com os números girando
  const [totalMostrado, setTotalMostrado] = useState(
    () => ultimoTotalMostrado ?? totalHoje,
  );
  const [giro, setGiro] = useState(0);
  const segurou = useRef(false);

  const ganhoPendente = useRef(0);

  // uma pausa curta depois que o "Ganho da corrida" sai, antes de os números girarem
  const [pausando, setPausando] = useState(false);
  const segura = segurarValor || pausando;

  useEffect(() => {
    if (segurarValor) {
      setPausando(true);
      return;
    }

    const espera = setTimeout(() => setPausando(false), 600);

    return () => clearTimeout(espera);
  }, [segurarValor]);

  useEffect(() => {
    if (segurarValor) segurou.current = true;
    if (segurarValor && ganhoDaCorrida !== null) {
      ganhoPendente.current = ganhoDaCorrida;
    }
  }, [segurarValor, ganhoDaCorrida]);

  useEffect(() => {
    if (segura) return;

    // o histórico ainda não trouxe a corrida: soma o ganho na hora, para o giro
    // começar logo depois do "Ganho da corrida"
    if (
      segurou.current &&
      ganhoPendente.current > 0 &&
      ultimoTotalMostrado !== null &&
      !(totalHoje > totalMostrado)
    ) {
      const alvo =
        Math.round((totalMostrado + ganhoPendente.current) * 100) / 100;

      segurou.current = false;
      ganhoPendente.current = 0;
      ultimoTotalMostrado = alvo;
      setGiro((atual) => atual + 1);
      setTotalMostrado(alvo);
      return;
    }

    // espera o histórico chegar: antes disso o total é zero e apagaria o valor
    if (segura || carregando || (itens.length === 0 && !erro)) return;

    if (totalMostrado !== totalHoje) {
      if (segurou.current && ultimoTotalMostrado !== null) {
        setGiro((atual) => atual + 1);
      }
      setTotalMostrado(totalHoje);
    }

    segurou.current = false;
    ganhoPendente.current = 0;
    ultimoTotalMostrado = totalHoje;
  }, [segura, carregando, itens.length, erro, totalHoje, totalMostrado]);

  const valores: Record<string, string> = {
    ultima: painel.ultima,
    semana: painel.semana,
    porCorridaSemana: painel.porCorrida,
    porCorridaHoje: painel.porCorridaHoje,
    corridasSemana: painel.corridas,
    porKmHoje: painel.porKm,
    porKmSemana: painel.porKmSemana,
    taxaSemana: painel.taxa,
    dinheiroSemana: painel.dinheiroSemana,
    appSemana: painel.appSemana,
    saldo: reais(saldo),
  };
  // cada item leva ao período dele em "Seus ganhos"
  const semanal = () => setSeusGanhos("semanal");
  const diario = () => setSeusGanhos("diario");
  const acoes: Record<string, () => void> = {
    ultima: () => setHistoricoVisivel(true),
    semana: semanal,
    porCorridaSemana: semanal,
    porCorridaHoje: diario,
    corridasSemana: semanal,
    porKmHoje: diario,
    porKmSemana: semanal,
    taxaSemana: semanal,
    dinheiroSemana: semanal,
    appSemana: semanal,
    saldo: () => setCentralVisivel(true),
  };
  const celulas = selecionados.map((id) => ({
    id,
    rotulo: ROTULOS_PAINEL[id],
    valor: valores[id],
    onPress: acoes[id],
  }));

  const alternarPainel = () => {
    if (!visible) {
      void recarregar();
      api
        .get<{ saldo: number }>("/motorista/me/ganhos")
        .then(({ data }) => setSaldo(Number(data.saldo) || 0))
        .catch(() => {});
    }
    setVisible(!visible);
  };

  return (
    <>
      <View
        style={[StyleSheet.absoluteFill, styles.camadaPainel]}
        pointerEvents={visible ? "auto" : "none"}
      >
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            styles.fundo,
            { opacity: overlayOpacity },
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setVisible(false)}
            accessibilityLabel="Fechar painel de ganhos"
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.painel,
            {
              backgroundColor: cores.painel,
              // abaixo do botão de ganhos, que continua por cima
              paddingTop: insets.top + 76,
              transform: [{ translateY: slideAnim }],
            },
          ]}
        >
          {/* o conteúdo do painel, do título à meta, num cartão sobre o fundo lilás */}
          <View style={[styles.cartao, { backgroundColor: cores.cartao }]}>
            <View style={styles.tituloLinha}>
              <Text style={[styles.titulo, { color: cores.texto }]}>
                Painel
              </Text>
              <TouchableOpacity
                style={[styles.editar, { borderLeftColor: cores.borda }]}
                onPress={() => setEditarVisivel(true)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Editar painel"
              >
                <Ionicons
                  name="create-outline"
                  size={18}
                  color={cores.textoApoio}
                />
                <Text style={[styles.editarTexto, { color: cores.textoApoio }]}>
                  Editar
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.verMais}
                onPress={() => setSeusGanhos("semanal")}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Mais: abrir Seus ganhos"
              >
                <Text style={[styles.editarTexto, { color: cores.textoApoio }]}>
                  Mais
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={16}
                  color={cores.textoApoio}
                />
              </TouchableOpacity>
            </View>
            <View style={styles.grade}>
              {/* blocos cinza, 3 por fila: valor e legenda */}
              {celulas.map((celula) => (
                <TouchableOpacity
                  key={celula.id}
                  style={[
                    styles.celula,
                    { backgroundColor: escuro ? cores.item : "#EDEEF3" },
                  ]}
                  onPress={celula.onPress}
                  accessibilityRole="button"
                  accessibilityLabel={`${celula.rotulo}: ${celula.valor}`}
                >
                  <Text
                    style={[styles.celulaValor, { color: cores.texto }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {celula.valor}
                  </Text>
                  <Text
                    style={[styles.celulaRotulo, { color: cores.textoApoio }]}
                    numberOfLines={2}
                  >
                    {celula.rotulo}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity
              style={styles.botaoCentral}
              onPress={() => setCentralVisivel(true)}
              accessibilityRole="button"
            >
              <Text style={styles.botaoCentralTexto}>
                Ver Central de ganhos
              </Text>
            </TouchableOpacity>
          </View>

          {/* a meta de ganhos é um cartão à parte, abaixo do painel */}
          <View
            style={[
              styles.cartao,
              styles.cartaoMeta,
              { backgroundColor: cores.cartao },
            ]}
          >
            <TouchableOpacity
              style={styles.meta}
              onPress={() => setObjetivoVisivel(true)}
              accessibilityRole="button"
            >
              <Text style={[styles.metaTitulo, { color: cores.texto }]}>
                Meta de ganhos escolhida
              </Text>
              <View style={styles.metaLinha}>
                <Ionicons name="trophy-outline" size={24} color="#F5C518" />
                <View style={styles.metaTextos}>
                  <Text style={[styles.metaRotulo, { color: cores.texto }]}>
                    Objetivo semanal
                  </Text>
                  <Text style={[styles.metaSub, { color: cores.textoApoio }]}>
                    {meta
                      ? "Continue aumentando seus ganhos"
                      : "Toque para definir sua meta"}
                  </Text>
                </View>
                {meta !== null && (
                  <Text style={[styles.metaValores, { color: cores.texto }]}>
                    {`${reais(painel.ganhosSemana)} / ${reais(meta)}`}
                  </Text>
                )}
              </View>
              {meta !== null && (
                <View style={[styles.barra, { backgroundColor: cores.neutro }]}>
                  <View
                    style={[
                      styles.barraCheia,
                      {
                        width: `${Math.min(100, (painel.ganhosSemana / meta) * 100)}%`,
                      },
                    ]}
                  />
                </View>
              )}
            </TouchableOpacity>
          </View>

          {/* faixa branca no fim da folha, com a alça, como a da folha de baixo */}
          <View
            style={[styles.rodape, { backgroundColor: cores.cartao }]}
            {...puxarAlca.panHandlers}
          >
            <View
              style={[
                styles.alca,
                { backgroundColor: escuro ? "#6B727D" : "#C9CDD2" },
              ]}
            />
          </View>
        </Animated.View>
      </View>

      {!ocultarAtalho && (
        <SafeAreaView style={styles.container} pointerEvents="box-none">
          <View style={styles.valorButton}>
            <TouchableOpacity
              onPress={() => setMostrarValor((atual) => !atual)}
              accessibilityRole="button"
              accessibilityLabel={
                mostrarValor
                  ? "Ocultar ganhos de hoje"
                  : "Mostrar ganhos de hoje"
              }
            >
              <Ionicons
                name={mostrarValor ? "eye" : "eye-off"}
                size={21}
                color="#fff"
              />
            </TouchableOpacity>

            <View style={styles.separator} />

            <TouchableOpacity
              style={styles.abrirPainel}
              onPress={alternarPainel}
              accessibilityRole="button"
              accessibilityLabel={
                visible ? "Fechar painel de ganhos" : "Abrir painel de ganhos"
              }
            >
              {mostrarValor && !erro ? (
                <ValorRolante texto={reais(totalMostrado)} giro={giro} />
              ) : (
                <Text style={styles.valorText}>
                  {mostrarValor ? "Indisponível" : "••••••"}
                </Text>
              )}
              <Ionicons
                name={visible ? "chevron-up" : "chevron-down"}
                size={20}
                color="#fff"
              />
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      )}

      <HistoricoCorridas
        visible={historicoVisivel}
        onClose={() => setHistoricoVisivel(false)}
      />
      <CentralGanhos
        visible={centralVisivel}
        onClose={() => setCentralVisivel(false)}
      />
      <ObjetivoSemanal
        visible={objetivoVisivel}
        onClose={() => setObjetivoVisivel(false)}
        meta={meta}
        ganhosSemana={painel.ganhosSemana}
        ganhosSemanaPassada={painel.ganhosSemanaPassada}
        onSalvarMeta={salvarMeta}
      />
      <EditarPainelGanhos
        visible={editarVisivel}
        onClose={() => setEditarVisivel(false)}
        opcoes={Object.keys(ROTULOS_PAINEL).map((id) => ({
          id,
          rotulo: ROTULOS_PAINEL[id],
          valor: valores[id],
        }))}
        selecionados={selecionados}
        fixos={FIXOS_PAINEL}
        maximo={MAXIMO_PAINEL}
        onConfirmar={salvarPainel}
      />
      <SeusGanhos
        visible={seusGanhos !== null}
        periodoInicial={seusGanhos ?? "semanal"}
        onClose={() => setSeusGanhos(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 9,
    alignItems: "center",
    pointerEvents: "box-none",
  },
  valorButton: {
    marginTop: 8,
    minHeight: 52,
    paddingHorizontal: 20,
    borderRadius: 26,
    backgroundColor: "#111",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    elevation: 5,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  separator: {
    width: 1,
    height: 26,
    backgroundColor: "#666",
  },
  abrirPainel: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  valorText: {
    color: "#FFF",
    fontSize: 19,
    fontWeight: "800",
  },
  camadaPainel: { zIndex: 8 },
  fundo: { backgroundColor: "rgba(0,0,0,0.6)" },
  painel: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 20,
    // a faixa branca da alça chega até a borda de baixo
    paddingBottom: 0,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    elevation: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
  },
  cartao: {
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 18,
  },
  cartaoMeta: { marginTop: 12 },
  rodape: {
    // vai de ponta a ponta, por cima do respiro lateral da folha
    marginHorizontal: -20,
    marginTop: 16,
    paddingTop: 14,
    paddingBottom: 14,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  alca: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  tituloLinha: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginBottom: 12,
  },
  titulo: { fontSize: 20, lineHeight: 26, fontWeight: "700", color: "#111" },
  editar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 32,
    paddingLeft: 16,
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  editarTexto: { fontSize: 16, color: "#8A8A8F" },
  // empurrado para a direita da linha do título
  verMais: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    minHeight: 32,
  },
  grade: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 10,
  },
  celula: {
    width: "31.5%",
    minHeight: 104,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 14,
  },
  celulaValor: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
    color: "#111",
    textAlign: "center",
  },
  celulaRotulo: {
    fontSize: 12,
    lineHeight: 16,
    color: "#5F6368",
    textAlign: "center",
  },
  botaoCentral: {
    marginTop: 20,
    minHeight: 48,
    borderRadius: 12,
    // o azul dos botões principais do app (como o Conectar), com texto branco
    // nos dois temas
    backgroundColor: AZUL_DE_DESTAQUE,
    alignItems: "center",
    justifyContent: "center",
  },
  botaoCentralTexto: { color: "#FFF", fontSize: 17, fontWeight: "800" },
  meta: {},
  metaTitulo: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "700",
    color: "#111",
    marginBottom: 12,
  },
  metaLinha: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },
  metaTextos: { flex: 1 },
  metaRotulo: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "600",
    color: "#111",
  },
  metaSub: { fontSize: 13, lineHeight: 18, color: "#5F6368" },
  metaValores: { fontSize: 15, fontWeight: "600", color: "#111" },
  barra: {
    height: 6,
    borderRadius: 3,
    backgroundColor: "#EEE",
    overflow: "hidden",
  },
  barraCheia: { height: "100%", backgroundColor: "#F5C518" },
});
