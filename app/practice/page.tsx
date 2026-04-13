'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '../../lib/supabase'
import { getCurrentUser } from '../../lib/auth'

// ─── Types ────────────────────────────────────────────────────────────────────

type Category   = 'prix' | 'timing' | 'besoin' | 'confiance' | 'concurrence'
type Difficulty = 'beginner' | 'intermediate' | 'advanced'
type Phase      = 'setup' | 'practice' | 'results'
type SelfRating = 1 | 2 | 3 | 4 | 5

type SessionStats = {
  total:   number
  average: number
  recent:  number[]
}

// ─── Meta ─────────────────────────────────────────────────────────────────────

const CATEGORIES: { key: Category; label: string; icon: string; description: string }[] = [
  { key: 'prix',        icon: '💰', label: 'Prix',        description: 'Trop cher, budget, concurrent moins cher'         },
  { key: 'timing',      icon: '⏰', label: 'Timing',      description: "Pas le bon moment, déjà fait, occupés"            },
  { key: 'besoin',      icon: '🤔', label: 'Besoin',      description: "Pas sale, quelqu'un le fait déjà, pas nécessaire" },
  { key: 'confiance',   icon: '🤝', label: 'Confiance',   description: "Besoin d'y penser, mauvaise expérience, garantie" },
  { key: 'concurrence', icon: '🏆', label: 'Concurrence', description: "Déjà avec quelqu'un, fidèle, matcher le prix"    },
]

const DIFFICULTIES: { key: Difficulty; label: string; color: string }[] = [
  { key: 'beginner',     label: 'Débutant',      color: 'border-green-300 bg-green-50 text-green-800'    },
  { key: 'intermediate', label: 'Intermédiaire', color: 'border-yellow-300 bg-yellow-50 text-yellow-800' },
  { key: 'advanced',     label: 'Avancé',        color: 'border-red-300 bg-red-50 text-red-800'          },
]

const SELF_RATINGS: { value: SelfRating; label: string; score: number; color: string }[] = [
  { value: 1, label: '😬 Raté',         score: 2,  color: 'border-red-300 bg-red-50 text-red-800'              },
  { value: 2, label: '😕 À travailler', score: 4,  color: 'border-orange-300 bg-orange-50 text-orange-800'     },
  { value: 3, label: '😐 Correct',      score: 6,  color: 'border-yellow-300 bg-yellow-50 text-yellow-800'     },
  { value: 4, label: '😊 Bien',         score: 8,  color: 'border-green-300 bg-green-50 text-green-800'        },
  { value: 5, label: '🔥 Solide',       score: 10, color: 'border-emerald-300 bg-emerald-50 text-emerald-800'  },
]

// ─── Objections & Model Answers ───────────────────────────────────────────────
// All in Quebec French. All specific to exterior/interior cleaning services:
// windows, gutters, pressure wash, revêtement, car detailing, bin cleaning.

type ObjectionEntry = { objection: string; model: string; tips: string[] }

const OBJECTIONS: Record<Category, Record<Difficulty, ObjectionEntry[]>> = {
  prix: {
    beginner: [
      {
        objection: "C'est trop cher pour laver des fenêtres.",
        model: "Je comprends que ça peut sembler beaucoup à première vue. Ce que j'entends souvent après le service, c'est que les clients réalisent à quel point c'est long et pénible à faire soi-même — sans avoir l'équipement, ni le résultat. Ce qu'on offre c'est pas juste des fenêtres propres, c'est du temps récupéré et un résultat professionnel sans traces. Est-ce que vous avez eu l'occasion de faire ça vous-même dans le passé?",
        tips: ["Valider sans baisser le prix", "Faire réaliser la valeur du temps", "Poser une question pour garder la conversation"],
      },
      {
        objection: "On n'a pas le budget pour ça là.",
        model: "Aucun problème, c'est une réalité. Est-ce que je peux vous demander — est-ce que c'est le prix total qui bloque, ou c'est vraiment pas le bon mois? Parce qu'on a des forfaits à la carte, vous pouvez commencer par juste les fenêtres extérieures ou juste les gouttières, et ajouter des services quand ça vous convient. L'idée c'est que vous partiez avec quelque chose aujourd'hui, même si c'est pas le forfait complet.",
        tips: ["Identifier si c'est le prix ou le timing", "Offrir une entrée plus petite", "Garder le pied dans la porte"],
      },
    ],
    intermediate: [
      {
        objection: "Votre concurrent fait les fenêtres pour la moitié du prix.",
        model: "C'est bon à savoir. Honnêtement, si quelqu'un offre la moitié du prix, il y a une raison — soit ils font la moitié du travail, soit ils utilisent des produits de moins bonne qualité, soit ils comptent sur le volume et pressent les jobs. Qu'est-ce qui était inclus exactement dans leur offre? Intérieur, extérieur, les deux? Les cadres et les moustiquaires? Parce que souvent quand on compare le détail, l'écart est beaucoup moins grand. Et si une vitre se raye ou si y'a un dommage, comment ça se règle avec eux?",
        tips: ["Ne jamais attaquer le concurrent directement", "Questionner les détails de l'offre", "Soulever la question de la responsabilité"],
      },
      {
        objection: "Je trouve que c'est cher pour du nettoyage de bacs à ordures.",
        model: "Je comprends que ça peut paraître comme un petit service, mais pensez-y — c'est le genre de chose que personne veut faire, que ça sent mauvais, et que ça prend du matériel spécialisé pour bien désinfecter. On utilise de l'eau chaude sous pression avec des désinfectants, on laisse pas juste rincer à l'eau froide. Pour ce que ça coûte, vous touchez plus jamais à ça, et ça sent pas l'été. Est-ce que vous voulez qu'on l'ajoute à votre forfait annuel pour que vous y pensiez même plus?",
        tips: ["Justifier le prix par le dégoût et la praticité", "Expliquer le processus professionnel", "Intégrer au forfait existant"],
      },
    ],
    advanced: [
      {
        objection: "Vous êtes le deuxième soumissionnaire et vous êtes beaucoup plus chers que l'autre.",
        model: "J'apprécie que vous me le disiez franchement. Dites-moi — qu'est-ce qui vous a quand même amené à nous rencontrer si vous avez déjà une offre moins chère? Il devait y avoir quelque chose. Ce que j'entends souvent, c'est que les gens veulent être rassurés sur la qualité avant de signer avec le moins cher. Je vais vous poser la vraie question : si on était au même prix, avec qui vous signeriez? Parce que si c'est nous, on peut regarder ce qu'on peut faire.",
        tips: ["Utiliser leur curiosité comme levier", "Trouver la préférence réelle", "Ouvrir la porte à une négociation partielle"],
      },
      {
        objection: "Pour le prix que vous demandez pour le lavage de revêtement, je pourrais juste l'acheter moi-même une pression-wash.",
        model: "C'est vrai qu'on peut acheter une pression-wash. Mais ce que les gens réalisent après, c'est qu'une machine résidentielle a pas la pression ni le débit pour faire ça efficacement, et surtout qu'il faut savoir comment travailler sur du revêtement — trop de pression et vous déclouerez les planches ou forcerez l'eau en dessous du parement. On a vu des dommages importants causés par des gens qui faisaient ça eux-mêmes. Notre équipe a l'équipement commercial et sait exactement quelle pression utiliser selon le matériau. Est-ce que votre revêtement c'est du vinyle, du bois ou de la fibre de ciment?",
        tips: ["Éduquer sur les risques du DIY", "Démontrer l'expertise technique", "Poser une question pour engager"],
      },
    ],
  },

  timing: {
    beginner: [
      {
        objection: "C'est pas le bon moment, rappelez-moi au printemps.",
        model: "Parfait, le printemps c'est notre saison la plus occupée. Je veux juste vous mentionner qu'on se remplit vite — les créneaux de mai et juin partent en quelques semaines. Si vous me donnez 2 minutes maintenant, on peut noter votre nom sur notre liste de priorité printemps et je vous rappelle en mars pour confirmer. Comme ça vous avez votre place sans rien payer aujourd'hui. Ça vous convient?",
        tips: ["Créer de l'urgence réelle sans pression", "Offrir une réservation sans engagement", "Garder le contrôle du prochain contact"],
      },
      {
        objection: "On est occupés là, c'est pas le temps.",
        model: "Aucun problème, je serai court. La bonne nouvelle avec notre service c'est que vous avez rien à faire — vous nous donnez accès à l'extérieur, on s'occupe de tout. Pas besoin d'être là. Est-ce que vous avez 2 minutes cette semaine pour qu'on se rencontre rapidement, ou préférez-vous qu'on règle ça par texto?",
        tips: ["Réduire la friction perçue", "Souligner qu'ils n'ont rien à faire", "Offrir le chemin le plus simple"],
      },
    ],
    intermediate: [
      {
        objection: "On vient de faire faire les fenêtres le mois passé.",
        model: "Parfait, tant mieux! C'est votre fournisseur habituel ou quelqu'un de nouveau? Je pose la question parce que c'est pas pour les fenêtres que je vous contacte aujourd'hui — on a aussi le lavage de revêtement, les gouttières, et le nettoyage de bacs à ordures. C'est le genre de services que beaucoup de gens font pas régulièrement et qui font une grosse différence. Est-ce que vous êtes à jour là-dessus?",
        tips: ["Pivoter vers d'autres services", "Ne pas défendre un terrain perdu", "Ouvrir une nouvelle conversation"],
      },
      {
        objection: "On va attendre après les rénovations pour faire nettoyer.",
        model: "Ça fait du sens d'attendre pour certaines choses. Par contre, si vous avez des travailleurs qui rentrent et sortent, vos fenêtres et votre revêtement vont ramasser beaucoup de poussière de construction — c'est pas le même genre de saleté que la pluie ou la pollution, ça colle. Un nettoyage post-construction c'est justement notre spécialité. Est-ce que vous savez à peu près quand les travaux finissent? On pourrait planifier ça dans votre calendrier pour que ce soit fait rapidement après.",
        tips: ["Transformer le timing en opportunité", "Mentionner la spécificité post-construction", "Prendre un engagement futur concret"],
      },
    ],
    advanced: [
      {
        objection: "Le propriétaire est pas là avant septembre, personne peut autoriser ça.",
        model: "Je comprends. Est-ce qu'il y a quelqu'un d'autre qui peut prendre ce genre de décision en son absence — un gérant d'immeuble, un conjoint, quelqu'un qui s'occupe de la propriété? Si non, pas de problème — est-ce que je peux vous envoyer une soumission écrite que vous pouvez lui transmettre ou lui présenter à son retour? Comme ça la décision est déjà facile à prendre quand il revient.",
        tips: ["Identifier un autre décideur", "Préparer le terrain pour son retour", "Laisser un document qui vend à votre place"],
      },
      {
        objection: "On fait faire notre entretien annuel au complet à l'automne, on change pas ça.",
        model: "C'est une bonne habitude d'avoir une routine. Permettez-moi de vous poser une question — est-ce que votre entretien d'automne inclut le lavage extérieur, le dégraissage de l'entrée, et les gouttières? Parce que si c'est tout regroupé avec le même fournisseur, c'est bien. Mais si certains de ces services sont pas couverts, ou si vous avez un seul fournisseur et qu'il est pas disponible, c'est là qu'on peut être complémentaires. On cherche pas à remplacer ce qui marche — on veut combler ce qui manque.",
        tips: ["Respecter leur système existant", "Chercher les lacunes, pas remplacer", "Positionner comme complément, pas compétition"],
      },
    ],
  },

  besoin: {
    beginner: [
      {
        objection: "Les fenêtres sont pas si sales, ça peut attendre.",
        model: "Je vous entends — de l'intérieur ça paraît moins. Mais ce que vous voyez pas, c'est le calcaire qui s'accumule sur le verre de l'extérieur. Plus ça attend, plus c'est dur à enlever et plus ça peut endommager le verre à long terme. C'est un peu comme les dents — attendre c'est jamais une bonne idée. Est-ce que vous voulez qu'on passe juste faire un regard gratuit? Si c'est vraiment correct, on va vous le dire honnêtement.",
        tips: ["Éduquer sur les dommages invisibles", "Comparaison concrète", "Offrir une inspection sans pression"],
      },
      {
        objection: "La pression-wash sur l'entrée c'est pas vraiment nécessaire.",
        model: "Je comprends. Par contre, les entrées de cour accumulent de l'huile à moteur, du sel de déglaçage et des algues — c'est glissant l'hiver et ça abîme le béton ou l'asphalte à long terme. Un bon nettoyage une fois par année, c'est autant de l'entretien que de l'esthétique. Et honnêtement, le résultat est frappant — les clients sont souvent surpris de voir à quel point ça change l'apparence générale de la maison. Voulez-vous qu'on inclue ça dans une visite?",
        tips: ["Sécurité + entretien + esthétique = trois angles", "Avant/après frappant comme argument", "Proposer de l'inclure à une visite existante"],
      },
    ],
    intermediate: [
      {
        objection: "Mon gars de maison s'occupe de ça.",
        model: "C'est bien d'avoir quelqu'un de confiance. Est-ce qu'il a l'équipement pour le lavage sous pression des gouttières et du revêtement, ou c'est plutôt des petits travaux intérieurs qu'il fait? La raison que je pose la question, c'est que le nettoyage extérieur professionnel demande des équipements spécifiques et des produits adaptés aux surfaces. Si votre gars le fait déjà bien, tant mieux. Mais si c'est pas dans ses cordes, c'est là qu'on peut compléter ce qu'il fait.",
        tips: ["Ne pas dévaluer leur ressource existante", "Questionner les capacités réelles", "Se positionner en complémentarité"],
      },
      {
        objection: "Les gouttières ont été faites il y a pas longtemps.",
        model: "Parfait, tant mieux. Est-ce que c'est quelqu'un de spécialisé qui les a faites, ou c'était plus un nettoyage général? Je pose la question parce que les gouttières c'est une chose, mais vérifier qu'elles sont bien fixées, que les joints sont étanches et que l'eau s'écoule correctement c'en est une autre. On fait pas juste vider les débris — on fait un contrôle visuel complet. Ça vous coûte rien qu'on passe les vérifier rapidement.",
        tips: ["Distinguer nettoyage et inspection", "Offrir quelque chose de gratuit", "Ajouter de la valeur au-delà du service basique"],
      },
    ],
    advanced: [
      {
        objection: "On a un concierge interne, c'est lui qui fait tout l'entretien extérieur.",
        model: "C'est une bonne structure. Est-ce que votre concierge a accès à l'équipement commercial pour le lavage haute pression et les produits pour le revêtement? Parce que c'est le genre de travaux où le matériel fait vraiment toute la différence. Ce qu'on entend souvent dans les immeubles avec concierge, c'est qu'ils s'occupent bien du quotidien, mais le grand ménage annuel — revêtement, stationnement, fenêtres des étages — c'est là qu'ils nous appellent. Est-ce que votre concierge fait ces travaux-là lui-même présentement?",
        tips: ["Respecter le rôle du concierge", "Cibler les travaux hors de sa portée", "Poser une question qui révèle les lacunes"],
      },
      {
        objection: "On loue la propriété, le propriétaire s'occupe de l'entretien.",
        model: "Je comprends. Dans ce cas, est-ce que c'est vous qui communiquez avec le propriétaire, ou lui qui décide de tout? La raison que je pose la question, c'est que plusieurs locataires font appel à nous pour des services que le propriétaire couvre pas — le nettoyage de voiture, les fenêtres intérieures, les bacs à ordures. Ce sont des services qui améliorent votre confort à vous directement. Est-ce que c'est quelque chose qui vous intéresserait?",
        tips: ["Pivoter vers les services qui concernent le locataire", "Séparer clairement les responsabilités", "Trouver un angle qui les touche directement"],
      },
    ],
  },

  confiance: {
    beginner: [
      {
        objection: "J'ai besoin d'en parler avec mon conjoint avant de décider.",
        model: "Bien sûr, c'est normal de décider à deux pour ce genre de chose. Pour vous faciliter la conversation, je peux vous envoyer notre soumission par courriel avec le détail de ce qui est inclus, les photos avant/après de maisons similaires, et nos avis clients. Comme ça votre conjoint a toute l'information. Est-ce que vous pouvez me donner votre courriel? Et à quel moment vous pensez en parler — ce soir ou cette semaine?",
        tips: ["Faciliter la discussion en couple", "Laisser un document qui vend à votre place", "Fixer un échéancier pour le suivi"],
      },
      {
        objection: "Je suis pas sûr, laissez-moi y réfléchir.",
        model: "Pas de problème, je veux pas vous mettre de pression. Avant que je parte, j'aimerais juste comprendre — qu'est-ce qui ferait que vous seriez à l'aise pour dire oui? Est-ce que c'est une question de prix, de timing, ou y'a quelque chose que je vous ai pas bien expliqué? Parce que souvent 'j'ai besoin d'y réfléchir' veut dire qu'il y a une question qui est restée sans réponse, et j'aime mieux qu'on la règle maintenant.",
        tips: ["Identifier le vrai blocage", "Normaliser la question", "Garder la conversation ouverte au lieu de partir"],
      },
    ],
    intermediate: [
      {
        objection: "J'ai eu une mauvaise expérience avec une compagnie de nettoyage, ils ont rayé ma vitre.",
        model: "Je comprends que ça crée une méfiance, et c'est tout à fait légitime. Ce qui est arrivé arrive quand les techniciens utilisent des outils abrasifs ou pas les bons produits selon le type de verre. Chez nous, tous nos techniciens sont formés spécifiquement pour ça, et on est pleinement assurés — si jamais il arrive quelque chose, on répare ou on rembourse sans discussion. Est-ce que vous êtes à l'aise si je vous montre notre politique et si je vous donne le contact d'un client récent dans votre quartier?",
        tips: ["Valider la frustration sans défendre la compétition", "Expliquer pourquoi ça n'arrivera pas chez vous", "Offrir une preuve sociale locale"],
      },
      {
        objection: "Comment je sais que vos employés sont fiables? C'est ma maison.",
        model: "C'est une très bonne question et je l'apprécie. Tous nos employés sont vérifiés antécédents avant d'être embauchés, et on travaille toujours en équipe de deux — jamais quelqu'un seul. En plus, on est entièrement assurés en responsabilité civile, donc si quoi que ce soit arrive à votre propriété, vous êtes protégés. On a aussi des centaines d'avis Google de clients qui nous font confiance depuis des années. Est-ce que vous voulez que je vous en montre quelques-uns?",
        tips: ["Adresser la sécurité directement et en détail", "Mentionner l'assurance clairement", "Offrir des preuves concrètes"],
      },
    ],
    advanced: [
      {
        objection: "Qu'est-ce qui arrive si vous endommagez quelque chose sur ma maison?",
        model: "C'est exactement la bonne question à poser avant de signer avec qui que ce soit. Voici comment ça fonctionne chez nous : on est couverts par une assurance responsabilité civile de deux millions de dollars. Si on cause un dommage — une vitre, un revêtement, n'importe quoi — on le répare ou on le rembourse à la valeur de remplacement, pas à la valeur dépréciée. Vous aurez jamais à vous battre pour être indemnisé. Est-ce que vous voulez qu'on inclue ça dans notre contrat écrit?",
        tips: ["Donner les chiffres concrets de l'assurance", "Mentionner le contrat écrit", "Démontrer une politique claire et sans ambiguïté"],
      },
      {
        objection: "Vos avis en ligne sont bons mais j'en connais personne qui a utilisé vos services.",
        model: "C'est normal de vouloir une référence personnelle, je comprends. On a des clients dans votre secteur — avec leur permission, je peux vous donner le contact d'un voisin ou d'une personne dans votre rue qui peut vous parler de son expérience directement. Est-ce que c'est quelque chose qui vous aiderait à vous décider? En attendant, est-ce qu'il y a un petit service sur lequel on pourrait commencer pour que vous voyiez le travail par vous-même?",
        tips: ["Offrir une référence locale réelle", "Proposer un premier petit service comme test", "Laisser le produit parler de lui-même"],
      },
    ],
  },

  concurrence: {
    beginner: [
      {
        objection: "On a déjà quelqu'un pour le lavage de fenêtres.",
        model: "Parfait, tant mieux! Est-ce qu'il fait aussi le revêtement extérieur, les gouttières, et le nettoyage des bacs? Parce que souvent les gens ont quelqu'un pour les fenêtres mais pas pour le reste. C'est exactement là qu'on peut être utiles — soit compléter ce que votre fournisseur fait pas, soit vous offrir un forfait complet à un meilleur prix que d'avoir plusieurs personnes différentes.",
        tips: ["Accepter la réalité sans argumenter", "Chercher les services non couverts", "Positionner comme solution complète"],
      },
      {
        objection: "On a un voisin qui fait ça pas cher.",
        model: "C'est pratique d'avoir quelqu'un de confiance proche! Est-ce qu'il a l'assurance pour travailler chez vous? Je pose la question parce que si quelqu'un glisse sur votre toit ou endommage quelque chose chez vous, sans assurance, c'est votre responsabilité civile qui est engagée. C'est quelque chose que beaucoup de gens réalisent pas. Chez nous, vous êtes protégés à 100%. Est-ce que c'est quelque chose qui vous préoccupe?",
        tips: ["Ne pas attaquer le voisin personnellement", "Soulever le risque d'assurance", "Amener le client à réfléchir lui-même"],
      },
    ],
    intermediate: [
      {
        objection: "Notre fournisseur actuel est correct, on voit pas pourquoi changer.",
        model: "Je comprends, si quelqu'un fait bien le travail et que vous êtes satisfaits, c'est logique de rester. Je vais pas essayer de vous convaincre de changer juste pour changer. Ce que je veux juste savoir, c'est : est-ce que votre fournisseur actuel couvre tout ce qu'on offre — revêtement, bacs, détail d'auto, toutes les fenêtres intérieures et extérieures? Parce que si c'est le cas et que vous êtes heureux, je veux pas vous déranger. Mais s'il y a des services qu'il fait pas, c'est là qu'on peut être complémentaires.",
        tips: ["Respecter la relation existante", "Chercher les angles non couverts", "Éviter de forcer un choix binaire"],
      },
      {
        objection: "On est avec la même compagnie depuis 4 ans, c'est une relation établie.",
        model: "Quatre ans, c'est une belle relation — ça veut dire que vous avez confiance en eux, et ça se respecte. Je vais pas vous demander de couper ce lien-là. Par contre, est-ce qu'ils ont évolué avec vous? Est-ce que le prix est resté correct, la qualité constante, et est-ce qu'ils vous ont proposé des nouveaux services? Parce que la loyauté doit être dans les deux sens. Ça fait quand même du sens de comparer de temps en temps pour savoir si vous avez encore la meilleure entente.",
        tips: ["Valider la loyauté", "Questionner si la relation est réciproque", "Ouvrir la porte à une comparaison objective"],
      },
    ],
    advanced: [
      {
        objection: "Notre fournisseur actuel nous a offert de matcher n'importe quel prix qu'on leur apporte.",
        model: "Intéressant — ça veut dire qu'ils savent que vous magasinez et qu'ils ont de la marge dans leur prix actuel. Ce que ça me dit, c'est qu'ils vous chargent probablement plus que nécessaire depuis le début. La vraie question c'est pas juste le prix — c'est : pourquoi vous avez pris le temps de nous rencontrer? Si c'était juste une question de prix, vous auriez juste envoyé notre soumission à votre fournisseur. Y'a quelque chose que vous cherchez qu'ils vous donnent peut-être pas.",
        tips: ["Retourner le 'price match' contre le fournisseur actuel", "Trouver la vraie raison de la rencontre", "Forcer une réflexion sur la valeur, pas juste le prix"],
      },
      {
        objection: "Notre gestionnaire d'immeuble a une entente exclusive avec une autre compagnie.",
        model: "Je comprends, les contrats exclusifs c'est une réalité. Est-ce que cette entente couvre absolument tous les services extérieurs, ou y'a des choses que l'autre compagnie fait pas? Souvent les contrats exclusifs couvrent les services principaux mais laissent de la place pour des services spécialisés — nettoyage de stationnement, bacs à déchets, détail de véhicules des résidents. Y'a aussi la question du renouvellement — quand est-ce que leur contrat se renouvelle? Parce qu'on serait intéressés à soumettre.",
        tips: ["Chercher les services hors contrat", "Prendre une position pour le prochain renouvellement", "Toujours planter une graine pour le futur"],
      },
    ],
  },
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]
}

function scoreColor(score: number): string {
  if (score >= 8) return 'text-green-600'
  if (score >= 5) return 'text-yellow-600'
  return 'text-red-600'
}

function scoreBg(score: number): string {
  if (score >= 8) return 'border-green-200 bg-green-50'
  if (score >= 5) return 'border-yellow-200 bg-yellow-50'
  return 'border-red-200 bg-red-50'
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function PracticePage() {
  const router = useRouter()

  const [repId,   setRepId]   = useState('')
  const [loading, setLoading] = useState(true)

  const [phase,      setPhase]      = useState<Phase>('setup')
  const [category,   setCategory]   = useState<Category>('prix')
  const [difficulty, setDifficulty] = useState<Difficulty>('beginner')
  const [entry,      setEntry]      = useState<ObjectionEntry | null>(null)
  const [response,   setResponse]   = useState('')
  const [rating,     setRating]     = useState<SelfRating | null>(null)
  const [saving,     setSaving]     = useState(false)
  const [saved,      setSaved]      = useState(false)
  const [stats,      setStats]      = useState<SessionStats | null>(null)

  // ── Load user ───────────────────────────────────────────────────────────────
  useEffect(() => {
    const init = async () => {
      const { user } = await getCurrentUser()
      if (!user) { router.push('/login'); return }
      setRepId(user.id)
      setLoading(false)
    }
    init()
  }, [router])

  // ── Load stats ──────────────────────────────────────────────────────────────
  const loadStats = useCallback(async () => {
    if (!repId) return
    const { data } = await supabase
      .from('practice_sessions')
      .select('score, created_at')
      .eq('rep_id', repId)
      .order('created_at', { ascending: false })
      .limit(50)

    if (!data || data.length === 0) {
      setStats({ total: 0, average: 0, recent: [] })
      return
    }

    const average = data.reduce((s, r) => s + r.score, 0) / data.length
    const recent  = data.slice(0, 7).map(r => r.score).reverse()
    setStats({ total: data.length, average: Math.round(average * 10) / 10, recent })
  }, [repId])

  useEffect(() => { if (repId) loadStats() }, [repId, loadStats])

  // ── Start practice ──────────────────────────────────────────────────────────
  const startPractice = (cat?: Category, diff?: Difficulty) => {
    const c = cat  ?? category
    const d = diff ?? difficulty
    const pool = OBJECTIONS[c][d]
    setCategory(c)
    setDifficulty(d)
    setEntry(pickRandom(pool))
    setResponse('')
    setRating(null)
    setSaved(false)
    setPhase('practice')
  }

  const startRandom = () => {
    const c = pickRandom(CATEGORIES).key
    const d = pickRandom(DIFFICULTIES).key
    startPractice(c, d)
  }

  // ── Submit ──────────────────────────────────────────────────────────────────
  const handleReveal = () => {
    if (!response.trim()) return
    setPhase('results')
  }

  // ── Save rating ─────────────────────────────────────────────────────────────
  const handleSaveRating = async (r: SelfRating) => {
    if (!entry || !repId || saved) return
    setRating(r)
    setSaving(true)

    const score = SELF_RATINGS.find(x => x.value === r)?.score ?? 5

    await supabase.from('practice_sessions').insert({
      rep_id:               repId,
      category,
      difficulty,
      objection_text:       entry.objection,
      rep_response:         response,
      score,
      feedback_strengths:   '',
      feedback_improvements: '',
      feedback_example:     entry.model,
    })

    setSaving(false)
    setSaved(true)
    loadStats()
  }

  const retry = () => {
    setResponse('')
    setRating(null)
    setSaved(false)
    setPhase('practice')
  }

  const newObjection = () => startPractice()

  const backToSetup = () => {
    setPhase('setup')
    setEntry(null)
    setResponse('')
    setRating(null)
    setSaved(false)
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-gray-50 text-black">
        <div className="mx-auto max-w-2xl px-4 py-8">
          <div className="rounded-2xl border bg-white p-6 text-sm text-gray-600">Chargement...</div>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-gray-50 text-black">
      <div className="mx-auto w-full max-w-2xl px-4 py-4 md:px-6 md:py-8">

        {/* Header */}
        <div className="sticky top-14 z-20 -mx-4 mb-4 border-b border-gray-200 bg-gray-50/95 px-4 pb-4 pt-2 backdrop-blur md:static md:mx-0 md:border-none md:bg-transparent md:px-0 md:pb-0 md:pt-0 md:mb-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div>
              <h1 className="text-2xl font-bold md:text-3xl">🎯 Pratique d'objections</h1>
              <p className="mt-1 text-sm text-gray-600">Réponds à l'objection, puis compare avec la réponse modèle.</p>
            </div>
            <div className="grid grid-cols-2 gap-2 md:flex">
              <Link href="/" className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium">
                Tableau de bord
              </Link>
              <Link href="/settings" className="flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium">
                Paramètres
              </Link>
            </div>
          </div>
        </div>

        {/* Stats bar */}
        {stats && stats.total > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-4 rounded-2xl border bg-white p-4 shadow-sm">
            <div className="text-center">
              <p className="text-[11px] uppercase tracking-wide text-gray-500">Sessions</p>
              <p className="text-lg font-bold">{stats.total}</p>
            </div>
            <div className="text-center">
              <p className="text-[11px] uppercase tracking-wide text-gray-500">Score moyen</p>
              <p className={`text-lg font-bold ${scoreColor(stats.average)}`}>{stats.average}/10</p>
            </div>
            {stats.recent.length > 0 && (
              <div className="flex-1 min-w-[120px]">
                <p className="mb-1 text-[11px] uppercase tracking-wide text-gray-500">Tendance</p>
                <div className="flex items-end gap-1 h-8">
                  {stats.recent.map((s, i) => (
                    <div
                      key={i}
                      className={`flex-1 rounded-sm ${s >= 8 ? 'bg-green-400' : s >= 5 ? 'bg-yellow-400' : 'bg-red-400'}`}
                      style={{ height: `${(s / 10) * 100}%`, minHeight: 4 }}
                      title={`${s}/10`}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Setup ──────────────────────────────────────────────────────────── */}
        {phase === 'setup' && (
          <div className="space-y-5">
            <section className="rounded-2xl border bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-base font-semibold">Catégorie d'objection</h2>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {CATEGORIES.map(cat => (
                  <button
                    key={cat.key}
                    onClick={() => setCategory(cat.key)}
                    className={`flex items-start gap-3 rounded-xl border p-3 text-left transition-all ${
                      category === cat.key
                        ? 'border-[#C8102E] bg-[#C8102E]/5'
                        : 'border-gray-200 bg-gray-50 hover:border-gray-300'
                    }`}
                  >
                    <span className="text-2xl shrink-0">{cat.icon}</span>
                    <div>
                      <p className="font-semibold text-sm">{cat.label}</p>
                      <p className="text-xs text-gray-500 mt-0.5">{cat.description}</p>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-base font-semibold">Niveau de difficulté</h2>
              <div className="grid grid-cols-3 gap-2">
                {DIFFICULTIES.map(d => (
                  <button
                    key={d.key}
                    onClick={() => setDifficulty(d.key)}
                    className={`rounded-xl border px-3 py-3 text-sm font-semibold transition-all ${
                      difficulty === d.key ? d.color : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </section>

            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => startPractice()}
                className="flex h-12 items-center justify-center rounded-xl bg-[#C8102E] px-4 text-sm font-bold text-white"
              >
                Commencer →
              </button>
              <button
                onClick={startRandom}
                className="flex h-12 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium"
              >
                🎲 Aléatoire
              </button>
            </div>
          </div>
        )}

        {/* ── Practice ───────────────────────────────────────────────────────── */}
        {phase === 'practice' && entry && (
          <div className="space-y-4">
            {/* Badges */}
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-black px-3 py-1 text-xs font-semibold text-white">
                {CATEGORIES.find(c => c.key === category)?.icon} {CATEGORIES.find(c => c.key === category)?.label}
              </span>
              <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${DIFFICULTIES.find(d => d.key === difficulty)?.color}`}>
                {DIFFICULTIES.find(d => d.key === difficulty)?.label}
              </span>
            </div>

            {/* Objection card */}
            <div className="rounded-2xl border-2 border-gray-900 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2">Le client te dit :</p>
              <p className="text-xl font-bold text-gray-900 leading-relaxed">"{entry.objection}"</p>
            </div>

            {/* Response */}
            <div className="rounded-2xl border bg-white p-5 shadow-sm">
              <label className="mb-2 block text-sm font-semibold">Ta réponse</label>
              <textarea
                value={response}
                onChange={(e) => setResponse(e.target.value)}
                placeholder="Réponds comme si tu parlais au client en ce moment..."
                rows={5}
                className="w-full rounded-xl border border-gray-300 bg-gray-50 px-4 py-3 text-sm outline-none focus:border-[#C8102E] resize-none"
              />
              <p className="mt-1 text-xs text-gray-400">{response.length} caractères</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={handleReveal}
                disabled={!response.trim()}
                className="flex h-12 items-center justify-center rounded-xl bg-[#C8102E] px-4 text-sm font-bold text-white disabled:opacity-40"
              >
                Voir la réponse modèle →
              </button>
              <button
                onClick={backToSetup}
                className="flex h-12 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium"
              >
                ← Retour
              </button>
            </div>
          </div>
        )}

        {/* ── Results ────────────────────────────────────────────────────────── */}
        {phase === 'results' && entry && (
          <div className="space-y-4">
            {/* Objection reminder */}
            <div className="rounded-2xl border-2 border-gray-900 bg-white p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-1">Objection</p>
              <p className="font-bold text-gray-900">"{entry.objection}"</p>
            </div>

            {/* Two column: yours vs model */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2">Ta réponse</p>
                <p className="text-sm text-gray-700 leading-relaxed">"{response}"</p>
              </div>

              <div className="rounded-2xl border border-[#C8102E] bg-white p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#C8102E] mb-2">💬 Réponse modèle</p>
                <p className="text-sm text-gray-900 leading-relaxed font-medium">"{entry.model}"</p>
              </div>
            </div>

            {/* Tips */}
            {entry.tips.length > 0 && (
              <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-600 mb-2">🔑 Techniques clés</p>
                <ul className="space-y-1">
                  {entry.tips.map((tip, i) => (
                    <li key={i} className="flex items-center gap-2 text-sm text-blue-900">
                      <span className="text-blue-400">•</span> {tip}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Self rating */}
            <div className="rounded-2xl border bg-white p-4 shadow-sm">
              <p className="text-sm font-semibold mb-3">
                {saved ? '✅ Session enregistrée' : 'Comment tu évalues ta réponse?'}
              </p>
              {!saved ? (
                <div className="grid grid-cols-5 gap-2">
                  {SELF_RATINGS.map(r => (
                    <button
                      key={r.value}
                      onClick={() => handleSaveRating(r.value)}
                      disabled={saving}
                      className={`rounded-xl border px-2 py-2 text-xs font-semibold transition-all ${
                        rating === r.value ? r.color : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className={`rounded-xl border p-3 text-center text-sm font-semibold ${scoreBg(SELF_RATINGS.find(r => r.value === rating)?.score ?? 5)}`}>
                  {SELF_RATINGS.find(r => r.value === rating)?.label} — {SELF_RATINGS.find(r => r.value === rating)?.score}/10 enregistré
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={retry}
                className="flex h-12 items-center justify-center rounded-xl bg-[#C8102E] px-4 text-sm font-bold text-white"
              >
                🔄 Réessayer
              </button>
              <button
                onClick={newObjection}
                className="flex h-12 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 text-sm font-medium"
              >
                ➡️ Prochaine objection
              </button>
            </div>
            <button
              onClick={backToSetup}
              className="w-full flex h-11 items-center justify-center rounded-xl border border-gray-200 bg-white px-4 text-sm text-gray-500"
            >
              Changer de catégorie
            </button>
          </div>
        )}
      </div>
    </main>
  )
}