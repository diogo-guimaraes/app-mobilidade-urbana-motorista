import {
  textoDaNota,
  textoDeCorridasDoPassageiro,
} from "@/domain/reputacaoPassageiro";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import { AudioPlayer, createAudioPlayer } from "expo-audio";
import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Text } from "@/components/common/Texto";
import {
  Animated,
  Easing,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { enderecoCurto } from "@/domain/endereco";
import {
  emDistancia,
  minutosEstimados,
  valoresSugeridos,
} from "@/domain/negocia";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// carregado só quando usado: a câmera nativa não existe no Expo Go
const DetectorDeGesto = lazy(() => import("./DetectorDeGesto"));

const emReaisCurto = (valor: number) =>
  `R$${valor.toFixed(2).replace(".", ",")}`;

// "x2,0": quantas vezes o preço dinâmico multiplica a tarifa da região
const textoDoMultiplicador = (multiplicador: number) =>
  `x${multiplicador.toFixed(1).replace(".", ",")}`;

interface RecebendoChamadaProps {
  onAceitar: () => void;
  onRecusar: () => void;
  // se o tempo acabar sem resposta; sem isso o fim do tempo conta como recusa
  onExpirar?: () => void;
  // quanto a chamada ainda toca para este motorista (a fila do servidor define);
  // sem isso valem os 20 s de sempre
  duracaoMs?: number;
  // Negocia: aceitar é mandar proposta pela oferta (sem valor) ou por outro valor
  negociavel?: boolean;
  onPropor?: (valorMotorista?: number) => void;
  valor?: number;
  // preço dinâmico embutido no valor: aparece como chip quando a chamada é dinâmica
  dinamico?: { multiplicador: number | null; valor: number } | null;
  distanciaAteOrigem?: number;
  distanciaDaCorrida?: number;
  origem?: string;
  destino?: string | null;
  paradas?: number;
  paraOutraPessoa?: boolean;
  categoria?: string | null;
  metodoPagamento?: string | null;
  notaPassageiro?: number | null;
  corridasPassageiro?: number;
  passageiroNovo?: boolean;
  // viagem compartilhada: vários embarques numa viagem só, valor da viagem inteira
  compartilhada?: {
    passageiros: number;
    embarques: number;
    bonus_percentual: number;
  } | null;
  // Negocia: o lápis abre o valor livre (OfertaNegociaMotorista)
  onEditarValor?: () => void;
  // altura do card, para o mapa enquadrar a rota acima dele
  onAlturaChange?: (altura: number) => void;
  // fechar a mão (pegar) aceita e abrir (soltar) recusa (câmera frontal)
  aceitarPorGesto?: boolean;
}

const ICONE_PAGAMENTO: Record<
  string,
  {
    nome: React.ComponentProps<typeof Ionicons>["name"];
    cor: string;
    rotulo: string;
  }
> = {
  dinheiro: { nome: "cash-outline", cor: "#21C987", rotulo: "Dinheiro" },
  pix: { nome: "qr-code-outline", cor: "#32BCAD", rotulo: "Pix" },
  cartao: { nome: "card-outline", cor: "#3488E8", rotulo: "Cartão" },
  // compartilhada: cada passageiro paga do seu jeito
  varios: { nome: "wallet-outline", cor: "#9CA3AF", rotulo: "Vários" },
};

const DURACAO_OFERTA_MS = 20_000;

const silenciar = (player: AudioPlayer | null) => {
  if (!player) return;

  try {
    player.loop = false;
  } catch {}

  try {
    player.pause();
  } catch {}

  try {
    player.remove();
  } catch {}
};

export default function RecebendoChamadas({
  onAceitar,
  onRecusar,
  onExpirar,
  duracaoMs,
  negociavel = false,
  onPropor,
  valor = 8.2,
  dinamico = null,
  distanciaAteOrigem,
  distanciaDaCorrida,
  origem,
  destino,
  paradas = 0,
  paraOutraPessoa = false,
  categoria,
  metodoPagamento,
  notaPassageiro,
  corridasPassageiro = 0,
  passageiroNovo,
  compartilhada,
  onEditarValor,
  onAlturaChange,
  aceitarPorGesto = false,
}: RecebendoChamadaProps) {
  const insets = useSafeAreaInsets();
  const pagamento =
    ICONE_PAGAMENTO[metodoPagamento ?? "dinheiro"] ?? ICONE_PAGAMENTO.dinheiro;
  const playerRef = useRef<AudioPlayer | null>(null);
  const onExpirarRef = useRef(onExpirar ?? onRecusar);

  useEffect(() => {
    onExpirarRef.current = onExpirar ?? onRecusar;
  }, [onExpirar, onRecusar]);
  const [progress] = useState(() => new Animated.Value(1));
  // vale o tempo de quando a chamada apareceu: as consultas seguintes não
  // reiniciam a barra nem o toque
  const [duracao] = useState(() =>
    duracaoMs && duracaoMs > 0 ? duracaoMs : DURACAO_OFERTA_MS,
  );
  const closedRef = useRef(false); // evita múltiplas chamadas de fechamento

  useEffect(() => {
    // O React remonta efeitos em desenvolvimento. Reiniciar estas refs evita
    // que a limpeza da primeira montagem deixe a oferta aberta para sempre.
    closedRef.current = false;
    progress.stopAnimation();
    progress.setValue(1);

    // anima barra
    const animacao = Animated.timing(progress, {
      toValue: 0,
      duration: duracao,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    animacao.start();

    // 🔹 O loop de pulsação agora é gerido pelo componente PulseOverlay,
    // então removemos a lógica de `pulseAnimationRef` daqui.

    let player: AudioPlayer | null = null;

    try {
      player = createAudioPlayer(require("../../assets/toque-chamada.mp3"));
      playerRef.current = player;

      // o toque é curto: repete enquanto a chamada estiver na tela
      player.loop = true;
      player.play();
    } catch {}

    // quem fecha a chamada é o tempo da barra, não o fim do som
    const expiracao = setTimeout(() => {
      if (closedRef.current) return;

      closedRef.current = true;

      silenciar(player);
      if (playerRef.current === player) playerRef.current = null;

      try {
        onExpirarRef.current();
      } catch {}
    }, duracao);

    // cleanup do effect
    return () => {
      closedRef.current = true;
      clearTimeout(expiracao);
      animacao.stop();

      silenciar(player); // para e descarrega o player
      if (playerRef.current === player) playerRef.current = null;
    };
  }, [progress, duracao]);

  const pararSom = () => {
    silenciar(playerRef.current);
    playerRef.current = null;
  };

  // função centralizada para fechar + parar/descarregar com proteção
  const closeAndUnload = () => {
    if (closedRef.current) return;
    closedRef.current = true;

    try {
      onRecusar(); // fecha o card
    } catch {
      // ignore callback errors
    }

    pararSom();
  };

  const acceptAndUnload = (valorProposto?: number) => {
    // chamado ao aceitar
    if (!closedRef.current) closedRef.current = true;

    try {
      if (negociavel && onPropor) onPropor(valorProposto);
      else onAceitar();
    } catch {
      // swallow
    }

    pararSom();
  };

  // o X da tela: no Negocia só some (não conta como recusa); na corrida
  // normal é a recusa de sempre
  const dispensar = () => {
    if (closedRef.current) return;
    closedRef.current = true;

    try {
      onExpirarRef.current();
    } catch {}

    pararSom();
  };

  // o tempo da chamada: a parte clara do topo e a barra encolhem juntas
  const larguraDoTempo = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });

  const emReais = (valorEmReais: number) =>
    `R$${valorEmReais.toFixed(2).replace(".", ",")}`;

  const valorPorKm =
    typeof distanciaDaCorrida === "number" && distanciaDaCorrida > 0
      ? `${emReais(valor / distanciaDaCorrida)}/km`
      : null;
  const ateEmbarque =
    typeof distanciaAteOrigem === "number"
      ? `${minutosEstimados(distanciaAteOrigem)} min (${emDistancia(distanciaAteOrigem)})`
      : "Embarque";
  // mesmo formato do embarque: minutos e distância da corrida até o fim
  const ateDestino =
    typeof distanciaDaCorrida === "number"
      ? `${minutosEstimados(distanciaDaCorrida)} min (${emDistancia(distanciaDaCorrida)})`
      : "Destino";
  const enderecoPartida = origem
    ? enderecoCurto(origem)
    : "Endereço de partida";
  const enderecoDestino = destino
    ? enderecoCurto(destino)
    : "Endereço de destino";
  const reputacao = [
    textoDaNota(notaPassageiro),
    textoDeCorridasDoPassageiro(corridasPassageiro, passageiroNovo),
  ]
    .filter(Boolean)
    .join(" · ");
  const sugestoes = negociavel ? valoresSugeridos(valor) : [];
  const titulo = [categoria ?? (negociavel ? "Negocia" : "Corrida")]
    .concat(negociavel ? [pagamento.rotulo] : [])
    .join(" · ");

  const conteudo = (
    <>
      <View style={styles.topo}>
        <Animated.View
          pointerEvents="none"
          style={[styles.tempoFundo, { width: larguraDoTempo }]}
        />
        {/* forma de pagamento: canto de cima à esquerda do card */}
        {!negociavel ? (
          <View style={styles.chipsTopo}>
            <View style={styles.chipPagamento}>
              <Ionicons name={pagamento.nome} size={15} color={pagamento.cor} />
              <Text style={styles.chipPagamentoTexto}>{pagamento.rotulo}</Text>
            </View>
            {/* a categoria é um badge ao lado da forma de pagamento */}
            <View style={styles.chipPagamento}>
              <Text style={styles.chipCategoriaTexto}>{titulo}</Text>
            </View>
          </View>
        ) : null}
        {/* fechar dentro do card, no canto de cima à direita */}
        <TouchableOpacity
          style={[
            styles.fechar,
            negociavel ? styles.fecharNegocia : styles.fecharNormal,
          ]}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={
            negociavel
              ? "Fechar a chamada, não afeta a taxa de aceitação"
              : "Recusar a chamada"
          }
          onPress={negociavel ? dispensar : closeAndUnload}
        >
          <Ionicons name="close" size={negociavel ? 20 : 22} color="#FFF" />
          {negociavel ? (
            <Text style={styles.fecharTexto}>Não afeta a TA</Text>
          ) : null}
        </TouchableOpacity>
        {negociavel ? (
          <View style={styles.chip}>
            <Text style={styles.chipTexto}>{titulo}</Text>
          </View>
        ) : null}
        <View style={styles.valorLinha}>
          <Text style={styles.valor}>{emReais(valor)}</Text>
          {!negociavel && dinamico?.multiplicador ? (
            <View style={styles.chipMultiplicador}>
              <Ionicons name="flash" size={15} color="#FFC400" />
              <Text style={styles.chipDinamicoTexto}>
                {textoDoMultiplicador(dinamico.multiplicador)}
              </Text>
            </View>
          ) : null}
        </View>
        {valorPorKm ? (
          <Text style={[styles.valorKm, !negociavel && styles.valorKmDestaque]}>
            {/* no grupo o valor é da viagem inteira, não de um passageiro */}
            {compartilhada ? `pela viagem toda · ${valorPorKm}` : valorPorKm}
          </Text>
        ) : null}
        {!negociavel ? (
          <View style={styles.chipsLinha}>
            {compartilhada ? (
              <View style={styles.chipCompartilhada}>
                <Ionicons name="people" size={15} color="#111" />
                <Text style={styles.chipCompartilhadaTexto}>
                  {`${compartilhada.embarques} embarques`}
                  {compartilhada.bonus_percentual > 0
                    ? ` · +${compartilhada.bonus_percentual}% bônus`
                    : ""}
                </Text>
              </View>
            ) : null}
            {dinamico ? (
              <View style={styles.chipDinamico}>
                <Ionicons name="cash" size={15} color="#FFC400" />
                <Text style={styles.chipDinamicoTexto}>
                  {`${emReaisCurto(dinamico.valor)} incluídos`}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.tempoBarra,
            negociavel ? styles.tempoBarraNegocia : styles.tempoBarraNormal,
            { width: larguraDoTempo },
          ]}
        />
      </View>

      <View style={styles.corpo}>
        <View style={styles.reputacao}>
          <Ionicons name="person-circle" size={18} color="#E8E8E8" />
          <Text style={styles.reputacaoTexto}>{reputacao}</Text>
        </View>


        <View style={styles.separador} />

        <View style={styles.ponto}>
          <View style={styles.ligacao} />
          <View style={[styles.icone, styles.iconeEmbarque]}>
            <Ionicons name="arrow-up" size={13} color="#FFF" />
          </View>
          <View style={styles.pontoTextos}>
            <Text style={styles.pontoTempo}>{ateEmbarque}</Text>
            <Text style={styles.pontoEndereco} numberOfLines={2}>
              {enderecoPartida}
            </Text>
          </View>
        </View>

        {paradas > 0 && !compartilhada ? (
          <View style={styles.ponto}>
            <View style={styles.ligacao} />
            <View style={[styles.icone, styles.iconeParada]}>
              <MaterialIcons name="pin-drop" size={14} color="#111" />
            </View>
            <View style={styles.pontoTextos}>
              <Text style={styles.pontoTempo}>
                {paradas} {paradas === 1 ? "Parada" : "Paradas"}
              </Text>
            </View>
          </View>
        ) : null}

        <View style={styles.ponto}>
          <View style={[styles.icone, styles.iconeDestino]}>
            <Ionicons name="arrow-down" size={13} color="#FFF" />
          </View>
          <View style={styles.pontoTextos}>
            <Text style={styles.pontoTempo}>
              {ateDestino}
              {compartilhada
                ? ` · ${compartilhada.passageiros} passageiros`
                : ""}
            </Text>
            <Text style={styles.pontoEndereco} numberOfLines={2}>
              {enderecoDestino}
            </Text>
            {paraOutraPessoa ? (
              <Text style={styles.paraOutraPessoa}>
                Corrida para outra pessoa
              </Text>
            ) : null}
          </View>
        </View>

        {negociavel ? (
          <>
            <TouchableOpacity
              style={styles.aceitar}
              activeOpacity={0.85}
              accessibilityRole="button"
              onPress={() => acceptAndUnload()}
            >
              <Text style={styles.aceitarTexto}>
                {`Aceitar por ${emReais(valor)}`}
              </Text>
            </TouchableOpacity>
            <View style={styles.sugestoes}>
              {sugestoes.map((sugerido) => (
                <TouchableOpacity
                  key={sugerido}
                  style={styles.sugestao}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Propor ${emReais(sugerido)}`}
                  onPress={() => acceptAndUnload(sugerido)}
                >
                  <Text style={styles.sugestaoTexto}>{emReais(sugerido)}</Text>
                </TouchableOpacity>
              ))}
              {onEditarValor ? (
                <TouchableOpacity
                  style={[styles.sugestao, styles.editar]}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Propor outro valor"
                  onPress={onEditarValor}
                >
                  <Ionicons name="pencil" size={20} color="#FFF" />
                </TouchableOpacity>
              ) : null}
            </View>
          </>
        ) : null}
      </View>
    </>
  );

  return (
    <View
      style={[
        styles.overlay,
        // o cartão não encosta na barra de gestos do Android
        { paddingBottom: Math.max(insets.bottom, 12) + 8 },
      ]}
      pointerEvents="box-none"
    >
      {aceitarPorGesto ? (
        <Suspense fallback={null}>
          {/* o mesmo que os botões: tocar no card aceita, o X recusa */}
          <DetectorDeGesto
            onAceitar={() => acceptAndUnload()}
            onRecusar={negociavel ? dispensar : closeAndUnload}
          />
        </Suspense>
      ) : null}

      <View
        style={styles.cardArea}
        onLayout={({ nativeEvent }) =>
          onAlturaChange?.(
            nativeEvent.layout.height + Math.max(insets.bottom, 12) + 8,
          )
        }
      >
        {negociavel ? (
          <View style={styles.card}>{conteudo}</View>
        ) : (
          // corrida normal: o card inteiro é o botão de aceitar, como no 99
          <TouchableOpacity
            style={styles.card}
            activeOpacity={0.9}
            accessibilityRole="button"
            accessibilityLabel={`Aceitar corrida de ${emReais(valor)}`}
            accessibilityHint="Toque no cartão para aceitar"
            onPress={() => acceptAndUnload()}
          >
            {conteudo}
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "flex-end",
    zIndex: 9999,
    elevation: 9999,
  },
  fechar: {
    position: "absolute",
    top: 10,
    right: 10,
    zIndex: 5,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  fecharNormal: { width: 40, height: 40, borderRadius: 20 },
  fecharNegocia: { height: 36, borderRadius: 18, paddingHorizontal: 12 },
  fecharTexto: { color: "#FFF", fontSize: 15, fontWeight: "600" },
  cardArea: { paddingHorizontal: 12 },
  card: {
    backgroundColor: "#1F1F1F",
    borderRadius: 16,
    overflow: "hidden",
  },
  topo: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 16,
    alignItems: "flex-start",
    backgroundColor: "#1F1F1F",
  },
  topoCentralizado: { alignItems: "center" },
  tempoFundo: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "#353535",
  },
  tempoBarra: { position: "absolute", left: 0, bottom: 0, height: 5 },
  tempoBarraNormal: { backgroundColor: "#FFD400" },
  tempoBarraNegocia: { backgroundColor: "#12A150" },
  chip: {
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 6,
  },
  chipTexto: { color: "#FFF", fontSize: 16, fontWeight: "700" },
  valor: { color: "#FFF", fontSize: 44, fontWeight: "700", lineHeight: 52 },
  valorKm: { color: "#BDBDBD", fontSize: 15, marginTop: 2 },
  valorKmDestaque: { color: "#FFF", fontSize: 18, fontWeight: "700" },
  chipPagamento: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  chipsTopo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 6,
  },
  chipCategoriaTexto: { color: "#FFF", fontSize: 14, fontWeight: "600" },
  valorLinha: { flexDirection: "row", alignItems: "center", gap: 10 },
  chipMultiplicador: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    backgroundColor: "rgba(255,196,0,0.16)",
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipPagamentoTexto: { color: "#FFF", fontSize: 14, fontWeight: "600" },
  chipDinamico: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,196,0,0.16)",
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginTop: 8,
  },
  chipDinamicoTexto: { color: "#FFC400", fontSize: 14, fontWeight: "700" },
  chipsLinha: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chipCompartilhada: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    backgroundColor: "#F5C542",
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginTop: 8,
  },
  chipCompartilhadaTexto: { color: "#111", fontSize: 14, fontWeight: "700" },
  corpo: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 18 },
  reputacao: { flexDirection: "row", alignItems: "center", gap: 8 },
  reputacaoTexto: { color: "#FFF", fontSize: 16 },
  separador: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#4A4A4A",
    marginVertical: 12,
  },
  ponto: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 10,
    position: "relative",
  },
  // linha pontilhada que desce do centro da bolinha até a próxima
  ligacao: {
    position: "absolute",
    left: 9,
    top: 24,
    bottom: -8,
    width: 1,
    borderStyle: "dashed",
    borderWidth: 1,
    borderColor: "#8A8A8A",
  },
  icone: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  iconeEmbarque: { backgroundColor: "#17C08A" },
  iconeDestino: { backgroundColor: "#F2662F" },
  iconeParada: { backgroundColor: "#FBC02D" },
  pontoTextos: { flex: 1 },
  pontoTempo: { color: "#FFF", fontSize: 23, fontWeight: "700" },
  pontoEndereco: { color: "#DADADA", fontSize: 20, lineHeight: 26 },
  paraOutraPessoa: {
    color: "#FBC02D",
    fontSize: 14,
    fontWeight: "700",
    marginTop: 4,
  },
  aceitar: {
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: "#FFD400",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  aceitarTexto: { color: "#111", fontSize: 17, fontWeight: "600" },
  sugestoes: { flexDirection: "row", gap: 8, marginTop: 10 },
  sugestao: {
    flex: 1,
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: "#3A3A3A",
    alignItems: "center",
    justifyContent: "center",
  },
  sugestaoTexto: { color: "#FFF", fontSize: 17, fontWeight: "700" },
  editar: { flex: 0, width: 64 },
});
