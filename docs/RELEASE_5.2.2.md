# BREACH // ZERO 5.2.2

## Changements

- Multijoueur : tout message d'un autre joueur est nettoyé avant d'entrer dans le jeu. Un nom piégé ne peut plus injecter de code dans la partie des autres.
- Version Windows : Electron 45, fenêtre isolée (sandbox), qui ne peut plus quitter le jeu. Une adresse mal formée n'arrête plus le serveur local.
- Android : la sauvegarde automatique du système est désactivée.
- Composants à jour, `npm audit` sans alerte.
