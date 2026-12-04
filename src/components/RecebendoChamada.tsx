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
import { useTema } from "@/theme/tema";

// carregado só quando usado: a câmera nativa não existe no Expo Go
const DetectorDeGesto = lazy(() => import("./DetectorDeGesto"));

// Ondas que saem de fora do canto inferior esquerdo e sobem pelo cartão, por
// trás do conteúdo. O cartão corta o que passar da borda (overflow hidden).
// Um único relógio (0 a 1) move as ondas, cada uma defasada em 1/ONDAS do
// ciclo. Com uma só onda, ela some um pouco antes do fim e há uma pausa curta.
const ONDAS = 1;
const DURACAO_CICLO = 2200;
const PASSOS = 12;
const ESCALA_FINAL = 14;
const OPACIDADE_INICIAL = 0.2;

const desacelera = (p: number) => 1 - (1 - p) * (1 - p);

// Valores da onda ao longo do relógio t (0 a 1), com a fase deslocada em "d":
// a onda começa em p = d, chega a p = 1 e recomeça em p = 0 até voltar a d.
function pontosDaOnda(d: number, valorEm: (p: number) => number) {
  const entrada: number[] = [];
  const saida: number[] = [];
  for (let k = 0; k <= PASSOS; k++) {
    const p = k / PASSOS;
    if (p >= d - 1e-9) {
      entrada.push(p - d);
      saida.push(valorEm(p));
    }
  }
  if (d > 0) {
    entrada.push(1 - d + 1e-4);
    saida.push(valorEm(0));
    for (let k = 1; k <= PASSOS; k++) {
      const p = k / PASSOS;
      if (p <= d + 1e-9) {
        entrada.push(Math.min(1, p + 1 - d));
        saida.push(valorEm(p));
      }
    }
  }
  return { inputRange: entrada, outputRange: saida };
}

function OndasPulsando({ cor }: { cor: string }) {
  const [relogio] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(relogio, {
        toValue: 1,
        duration: DURACAO_CICLO,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [relogio]);

  return (
    <View pointerEvents="none" style={styles.ondasContainer}>
      {Array.from({ length: ONDAS }, (_, i) => {
        const d = i / ONDAS;
        return (
          <Animated.View
            key={i}
            style={[
              styles.onda,
              { backgroundColor: cor },
              {
                opacity: relogio.interpolate(
                  pontosDaOnda(
                    d,
                    (p) => OPACIDADE_INICIAL * Math.max(0, 1 - p / 0.85),
                  ),
                ),
                transform: [
                  {
                    scale: relogio.interpolate(
                      pontosDaOnda(
                        d,
                        (p) => 0.4 + (ESCALA_FINAL - 0.4) * desacelera(p),
                      ),
                    ),
                  },
                ],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const RAIO_CARTAO = 22;

// selo de segurança do passageiro: o nome e a cor do escudo
const SELOS_DO_PASSAGEIRO = {
  prata: { rotulo: "Nível Prata", cor: "#C9D1DB" },
  ouro: { rotulo: "Nível Ouro", cor: "#FFC531" },
} as const;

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
  // taxa de deslocamento já somada ao valor, em R$
  taxaDeslocamento?: number | null;
  // selo do passageiro ao lado das corridas dele
  nivelPassageiro?: "prata" | "ouro" | null;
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
  taxaDeslocamento = null,
  nivelPassageiro = null,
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
  const { cores } = useTema();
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

  // a cor do cartão: azul na corrida normal, verde no Negocia
  const corDestaque = negociavel ? "#12A150" : "#2563EB";

  // barra do tempo na lateral esquerda: desce como um termômetro até a
  // chamada expirar
  const barraDoTempo = (
    <View pointerEvents="none" style={styles.trilhoLateral}>
      <Animated.View
        style={[
          styles.barraLateral,
          {
            backgroundColor: negociavel ? corDestaque : "#FFD400",
            height: progress.interpolate({
              inputRange: [0, 1],
              outputRange: ["0%", "100%"],
            }),
          },
        ]}
      />
    </View>
  );

  // fechar dentro do card, no canto de cima à direita
  const botaoFechar = (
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
  );

  // "3 min (1,2 km)": o tempo em destaque e a distância mais apagada. Na
  // coluna estreita da corrida normal os textos são um pouco menores.
  const tituloDoPonto = (texto: string, complemento = "") => {
    const [tempo, distancia] = texto.split(" (");
    return (
      <Text
        style={[styles.pontoTempo, !negociavel && styles.pontoTempoEstreito]}
      >
        {negociavel || !distancia ? (
          texto
        ) : (
          <>
            {tempo}
            <Text style={styles.pontoDistancia}>{`  (${distancia}`}</Text>
          </>
        )}
        {complemento}
      </Text>
    );
  };
  const estiloEndereco = [
    styles.pontoEndereco,
    !negociavel && styles.pontoEnderecoEstreito,
  ];
  const linhasDoEndereco = negociavel ? 2 : 3;

  const rota = (
    <>
      <View style={styles.ponto}>
        <View style={styles.ligacao} />
        <View style={[styles.icone, styles.iconeEmbarque]}>
          <Ionicons name="person" size={15} color="#FFF" />
        </View>
        <View style={styles.pontoTextos}>
          {tituloDoPonto(ateEmbarque)}
          <Text style={estiloEndereco} numberOfLines={linhasDoEndereco}>
            {enderecoPartida}
          </Text>
        </View>
      </View>

      {paradas > 0 && !compartilhada ? (
        <View style={styles.ponto}>
          <View style={styles.ligacao} />
          <View style={[styles.icone, styles.iconeParada]}>
            <MaterialIcons name="pin-drop" size={16} color="#FFF" />
          </View>
          <View style={styles.pontoTextos}>
            {tituloDoPonto(
              `${paradas} ${paradas === 1 ? "Parada" : "Paradas"}`,
            )}
          </View>
        </View>
      ) : null}

      <View style={styles.ponto}>
        <View style={[styles.icone, styles.iconeDestino]}>
          <Ionicons name="arrow-down" size={17} color="#FFF" />
        </View>
        <View style={styles.pontoTextos}>
          {tituloDoPonto(
            ateDestino,
            compartilhada ? ` · ${compartilhada.passageiros} passageiros` : "",
          )}
          <Text style={estiloEndereco} numberOfLines={linhasDoEndereco}>
            {enderecoDestino}
          </Text>
          {paraOutraPessoa ? (
            <Text style={styles.paraOutraPessoa}>
              Corrida para outra pessoa
            </Text>
          ) : null}
        </View>
      </View>
    </>
  );

  // corrida normal: coluna colorida com o dinheiro e o passageiro, e coluna
  // escura com o caminho e o botão
  const conteudoNormal = (
    <>
      <View style={styles.duasColunas}>
        <View style={[styles.painel, { backgroundColor: corDestaque }]}>
          {/* camada translúcida que desce junto com a barra do tempo */}
          {/* o invólucro cobre o painel inteiro, com o preenchimento (padding)
              incluído: a altura em % é a mesma da barra lateral */}
          <View pointerEvents="none" style={styles.painelTempoTrilho}>
            <Animated.View
              style={[
                styles.painelTempo,
                {
                  height: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: ["0%", "100%"],
                  }),
                },
              ]}
            />
          </View>
          <View style={styles.painelGrupo}>
            <View style={styles.painelPagamento}>
              <Ionicons name={pagamento.nome} size={16} color="#FFF" />
              <Text style={styles.painelPagamentoTexto}>
                {pagamento.rotulo.toUpperCase()}
              </Text>
            </View>
            {/* o multiplicador do dinâmico fica ao lado do R$, sem caixa */}
            <View style={styles.painelMoedaLinha}>
              <Text style={styles.painelMoeda}>R$</Text>
              {dinamico?.multiplicador ? (
                <View style={styles.painelMultiplicador}>
                  <Ionicons name="flash" size={16} color="#FFD400" />
                  <Text style={styles.chipDinamicoTexto}>
                    {textoDoMultiplicador(dinamico.multiplicador)}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text
              style={styles.painelValor}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {valor.toFixed(2).replace(".", ",")}
            </Text>
            {valorPorKm ? (
              <Text style={styles.painelTexto}>
                {/* no grupo o valor é da viagem inteira */}
                {compartilhada
                  ? `pela viagem toda · ${valorPorKm}`
                  : valorPorKm}
              </Text>
            ) : null}
            {/* o valor incluído do dinâmico, em texto, numa seção própria */}
            {dinamico || taxaDeslocamento || compartilhada ? (
              <View style={styles.painelLinha} />
            ) : null}
            {dinamico ? (
              <View style={styles.painelIncluido}>
                <Ionicons name="cash" size={16} color="#FFF" />
                <Text
                  style={[styles.chipDinamicoTexto, styles.painelTextoCentro]}
                >
                  {`${emReaisCurto(dinamico.valor)} incluídos`}
                </Text>
              </View>
            ) : null}
            {taxaDeslocamento ? (
              <View
                style={[
                  styles.painelIncluido,
                  dinamico && styles.painelIncluidoSeguinte,
                ]}
              >
                <Ionicons name="arrow-up-circle" size={18} color="#FFF" />
                <Text
                  style={[styles.chipDinamicoTexto, styles.painelTextoCentro]}
                >
                  {`Taxa de deslocamento ${emReaisCurto(taxaDeslocamento)}`}
                </Text>
              </View>
            ) : null}
            {compartilhada ? (
              <View style={styles.painelChip}>
                <Ionicons name="people" size={14} color="#7DB4FF" />
                <Text
                  style={[
                    styles.chipDinamicoTexto,
                    styles.painelChipLongo,
                    styles.textoCompartilhada,
                  ]}
                >
                  {`${compartilhada.embarques} embarques`}
                  {compartilhada.bonus_percentual > 0
                    ? ` · +${compartilhada.bonus_percentual}% bônus`
                    : ""}
                </Text>
              </View>
            ) : null}
          </View>
          <View style={styles.painelRodape}>
            <View style={styles.painelLinha} />
            <Text style={styles.painelCategoria}>{titulo}</Text>
          </View>
        </View>

        <View style={styles.lado}>
          {/* o pulso nasce no canto de baixo da parte escura; atrás do
              painel colorido ele não apareceria */}
          <OndasPulsando cor={corDestaque} />
          <View style={styles.ladoTopo}>
            {/* nota e corridas do passageiro; sem elas fica o rótulo */}
            <Text style={styles.ladoTitulo}>
              {reputacao ? `★ ${reputacao}` : "Chamada"}
            </Text>
            {nivelPassageiro ? (
              <View style={styles.selo}>
                <Ionicons
                  name="shield-checkmark"
                  size={16}
                  color={SELOS_DO_PASSAGEIRO[nivelPassageiro].cor}
                />
                <Text
                  style={[
                    styles.seloTexto,
                    { color: SELOS_DO_PASSAGEIRO[nivelPassageiro].cor },
                  ]}
                >
                  {SELOS_DO_PASSAGEIRO[nivelPassageiro].rotulo}
                </Text>
              </View>
            ) : null}
          </View>
          {rota}
          {/* o cartão inteiro aceita; o botão só deixa isso claro */}
          <View style={[styles.aceitar, styles.aceitarNoRodape]}>
            <Text style={styles.aceitarTexto}>Aceitar</Text>
          </View>
        </View>
      </View>
      {barraDoTempo}
    </>
  );

  const conteudoNegocia = (
    <>
      <OndasPulsando cor={corDestaque} />
      <View style={styles.topo}>
        {botaoFechar}
        <View style={styles.chip}>
          <Text style={styles.chipTexto}>{titulo}</Text>
        </View>
        <Text style={styles.valor}>{emReais(valor)}</Text>
        {valorPorKm ? (
          <Text style={styles.valorKm}>
            {compartilhada ? `pela viagem toda · ${valorPorKm}` : valorPorKm}
          </Text>
        ) : null}
      </View>

      <View style={styles.corpo}>
        <View style={styles.reputacao}>
          <Ionicons name="person-circle" size={18} color="#E8E8E8" />
          <Text style={styles.reputacaoTexto}>{reputacao}</Text>
        </View>

        <View style={styles.separador} />

        {rota}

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
      </View>
      {barraDoTempo}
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

      {/* recusar a corrida normal: no canto de cima à direita da tela, no
          lugar da lupa (que some durante a chamada) */}
      {!negociavel ? (
        <TouchableOpacity
          style={[
            styles.recusarNoTopo,
            { top: insets.top, backgroundColor: cores.superficie },
          ]}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Recusar a chamada"
          onPress={closeAndUnload}
        >
          <Ionicons name="close" size={28} color={cores.icone} />
        </TouchableOpacity>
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
          <View style={styles.card}>{conteudoNegocia}</View>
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
            {conteudoNormal}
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
  fecharNormal: { top: 4, right: 4, width: 40, height: 40, borderRadius: 20 },
  fecharNegocia: { height: 36, borderRadius: 18, paddingHorizontal: 12 },
  fecharTexto: { color: "#FFF", fontSize: 15, fontWeight: "600" },
  cardArea: { paddingHorizontal: 12 },
  card: {
    backgroundColor: "#1F1F1F",
    borderRadius: RAIO_CARTAO,
    overflow: "hidden",
  },
  topo: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 16,
    alignItems: "flex-start",
  },
  ondasContainer: StyleSheet.absoluteFill,
  onda: {
    position: "absolute",
    // centro fora do cartão, abaixo e à esquerda do canto: só a borda da
    // onda entra no cartão, subindo, e o miolo nunca aparece
    bottom: -90,
    left: -90,
    width: 80,
    height: 80,
    borderRadius: 40,
  },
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
  chipDinamicoTexto: { color: "#FFD400", fontSize: 16, fontWeight: "700" },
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
    left: 11,
    top: 28,
    bottom: -8,
    width: 1,
    borderStyle: "dashed",
    borderWidth: 1,
    borderColor: "#8A8A8A",
  },
  icone: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  iconeEmbarque: { backgroundColor: "#2563EB" },
  iconeDestino: { backgroundColor: "#F2662F" },
  iconeParada: { backgroundColor: "#3B82F6" },
  pontoTextos: { flex: 1 },
  pontoTempo: { color: "#FFF", fontSize: 23, fontWeight: "700" },
  pontoEndereco: { color: "#DADADA", fontSize: 20, lineHeight: 26 },
  paraOutraPessoa: {
    color: "#7DB4FF",
    fontSize: 16,
    fontWeight: "700",
    marginTop: 4,
  },
  aceitar: {
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: "#2563EB",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  trilhoLateral: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    width: 8,
    justifyContent: "flex-end",
    backgroundColor: "#454545",
  },
  barraLateral: { width: "100%" },
  aceitarTexto: { color: "#FFF", fontSize: 21, fontWeight: "700" },
  // corrida normal em duas colunas
  duasColunas: { flexDirection: "row", paddingLeft: 11 },
  painel: {
    width: "37%",
    padding: 14,
    overflow: "hidden",
    justifyContent: "space-between",
    gap: 16,
  },
  // tudo centralizado na coluna colorida
  painelGrupo: { alignItems: "center", alignSelf: "stretch" },
  // linha que separa as seções da coluna
  painelLinha: {
    alignSelf: "stretch",
    height: 1,
    backgroundColor: "rgba(255,255,255,0.45)",
    marginVertical: 10,
  },
  painelIncluido: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  painelIncluidoSeguinte: { marginTop: 8 },
  painelTextoCentro: { flexShrink: 1, textAlign: "center", color: "#FFF" },
  painelMoedaLinha: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 8,
  },
  painelMultiplicador: { flexDirection: "row", alignItems: "center", gap: 2 },
  painelTempoTrilho: { ...StyleSheet.absoluteFill, justifyContent: "flex-end" },
  painelTempo: { width: "100%", backgroundColor: "rgba(255,255,255,0.18)" },
  painelPagamento: { flexDirection: "row", alignItems: "center", gap: 5 },
  painelPagamentoTexto: { color: "#FFF", fontSize: 16, fontWeight: "700" },
  painelMoeda: {
    color: "#FFF",
    fontSize: 32,
    fontWeight: "700",
    lineHeight: 38,
  },
  painelValor: {
    color: "#FFF",
    fontSize: 44,
    fontWeight: "700",
    lineHeight: 50,
  },
  painelTexto: {
    color: "#FFF",
    fontSize: 17,
    fontWeight: "600",
    textAlign: "center",
  },
  painelChip: {
    flexDirection: "row",
    alignSelf: "center",
    alignItems: "center",
    gap: 4,
    borderRadius: 12,
    backgroundColor: "#1F1F1F",
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginTop: 8,
  },
  painelChipLongo: { flexShrink: 1 },
  textoCompartilhada: { color: "#7DB4FF" },
  painelRodape: { gap: 2, alignItems: "center", alignSelf: "stretch" },
  painelCategoria: {
    color: "#FFF",
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
  lado: {
    flex: 1,
    overflow: "hidden",
    paddingLeft: 12,
    paddingRight: 12,
    paddingTop: 6,
    paddingBottom: 14,
  },
  // altura do botão de fechar, que fica sobre esta linha
  ladoTopo: {
    minHeight: 48,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: 8,
    rowGap: 4,
    paddingTop: 6,
    marginBottom: 10,
  },
  selo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  seloTexto: { fontSize: 15, fontWeight: "700" },
  // mesmo tamanho e posição da lupa do menu de cima
  recusarNoTopo: {
    position: "absolute",
    right: 14,
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    elevation: 4,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  ladoTitulo: { color: "#FFF", fontSize: 17, fontWeight: "600" },
  pontoTempoEstreito: { fontSize: 22 },
  pontoDistancia: { color: "#FFF", fontSize: 22, fontWeight: "700" },
  pontoEnderecoEstreito: { fontSize: 18, lineHeight: 23 },
  aceitarNoRodape: { marginTop: "auto" },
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
