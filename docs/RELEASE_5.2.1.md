# BREACH // ZERO 5.2.1

## Changements

- Pause automatique lorsque la fenêtre perd le focus ou que l'application passe en arrière-plan. Reprise volontaire depuis le menu pause.
- Remise à zéro des commandes lors de la pause, du retour au menu et de la perte du verrouillage souris : tir, visée, déplacement, saut en attente, inclinaison et tableau des scores.
- Maintenir P ou Échap ne provoque plus une succession de pauses et reprises.
- Les boutons tactiles de tir et d'interaction suivent leur doigt même hors du bouton. La perte de capture annule l'action et permet un nouvel appui.
- Le relâchement d'un doigt ne coupe plus l'action tenue par un autre doigt.
- Réinitialisation des styles des boutons et du repère gyroscopique en masquant les commandes.
- Le lanceur Windows utilise la compilation locale actuelle. Le nom de l'APK est obtenu depuis la version du projet.

## Vérification

- Compilation TypeScript et Vite réussie.
- 15 tests Node réussis, dont 6 scénarios de commandes et les 4 contrôles de la coque Android.
- Test Electron avec le vrai moteur WebGL réussi : démarrage, partie Metro Labs, perte de focus, pause, remise à zéro, répétition de P ignorée, reprise et retour au menu.
- Suite Playwright historique non exécutée : module Python absent de cet environnement.
- Non vérifié sur téléphone physique ni en multijoueur réel. Les contrôles Android automatisés ne remplacent pas la vérification des barres système sur appareil.
- L'APK généré par le script local est une compilation debug, destinée au test.

Agent: Codex
