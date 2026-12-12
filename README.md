# Central Statuses

[![Add Central Statuses to Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fbuuuudzik%2FHA-Central-Statuses)
[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-FFDD00?style=for-the-badge&logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/buuuudzik)

Calculate central values from Home Assistant states, attributes, and other virtual statuses. A status is virtual by default. You can bind it to a writable entity or create a compatible Home Assistant helper directly in the editor.

## Install and configure

1. Use **Add to Home Assistant** above, then install and start **Central Statuses**.
2. Open **Configure → Add status**, give it a name, choose a calculation and add inputs. For example, choose **Average**, add two `cover.*` entities and enter `current_position` as the attribute for both. The overview shows each input and the result.
3. Leave the output blank to keep it virtual. To make the result available to Home Assistant automations, select an existing entity or choose **Create helper**. Boolean results use `input_boolean`, numbers use `input_number`, and text uses `input_text`. For numbers, adjust the bounds and step to fit the result. Creating a helper only creates the entity; save the configuration to bind it.
4. Save the configuration. The app writes to the selected entity when its value differs from the computed result. If an input required for the calculation is missing, the app leaves the bound entity at its last value.

Available calculations include OR, AND, count of active inputs, average, sum, minimum, maximum, median, first available input as text, and concatenation. Configure numeric precision, a stability delay, inversion, and whether missing inputs block calculation. The editor supports grouping statuses by zone; circular dependencies and duplicate outputs are rejected. HA entity inputs can be KNX entities when the KNX integration exposes them in Home Assistant.

**Settings** includes language selection, a JSON backup download and drag-and-drop restore. English is the fallback language; the app can pick up the supported language of Home Assistant.

## Dashboard cards

Use **Settings → Dashboard cards** to install files. Add `central_statuses:` to `configuration.yaml`, then restart Home Assistant Core. Register `/local/central_statuses/central-statuses.js` as a JavaScript module in Dashboard resources. After updates, the settings distinguish resources on disk from the running Core integration. Use **Test Core connection** to verify the latter. Changes to the integration files require a Core restart.

```yaml
type: custom:central-statuses
```

```yaml
type: custom:central-statuses-zone
zone: Kitchen
```

For a single status, set `status_id` instead of `zone`. Cards are read-only. For a standard user, every underlying input entity must be readable for its derived status to appear. **Administrator-only dashboard cards** restricts visibility further.

## Polski

Zainstaluj dodatek przyciskiem u góry. W **Konfiguracji** dodaj status, wybierz obliczenie i wprowadź encje, ich atrybuty lub inne statusy. Przykład to średnia atrybutu `current_position` kilku rolet. Puste wyjście daje wynik wirtualny. Możesz powiązać go z istniejącą encją lub utworzyć pomocnika przełącznika, liczby lub tekstu i zapisać powiązanie. W **Ustawieniach** znajdziesz język, kopię JSON, instalację i demo kart systemu oraz strefy. Po dodaniu `central_statuses:` uruchom ponownie Core i zarejestruj zasób widoczny w ustawieniach.

## Deutsch

Installiere die App über die Schaltfläche oben. Wähle eine Berechnung und füge Entitäten, Attribute oder andere Statuswerte hinzu. Ohne Ausgang bleibt der Wert virtuell. Du kannst einen vorhandenen Ausgang verbinden oder einen Schalter-, Zahlen- oder Texthelfer erstellen und speichern. In den Einstellungen findest du Sprache, JSON-Sicherung und Dashboard-Karten. Ergänze `central_statuses:`, starte Core neu und registriere die angezeigte Ressource.

## Español

Instala la aplicación mediante el botón de arriba. Selecciona un cálculo y añade entidades, atributos u otros estados. Una salida vacía mantiene el valor virtual. Puedes vincular una entidad existente o crear un ayudante booleano, numérico o textual. En Ajustes encontrarás idioma, copias JSON y tarjetas. Añade `central_statuses:`, reinicia Core y registra el recurso mostrado.

## Français

Installez le module avec le bouton ci-dessus. Sélectionnez un calcul et ajoutez des entités, des attributs ou d’autres états. Une sortie vide garde le résultat virtuel. Vous pouvez lier une entité existante ou créer un assistant booléen, numérique ou textuel. Les paramètres proposent la langue, les sauvegardes JSON et les cartes. Ajoutez `central_statuses:`, redémarrez Core et enregistrez la ressource affichée.

## Italiano

Installa il componente con il pulsante in alto. Scegli un calcolo e aggiungi entità, attributi o altri stati. Lascia vuota l’uscita per un risultato virtuale. Puoi collegare un’entità esistente o creare un assistente booleano, numerico o testuale. Nelle impostazioni trovi lingua, backup JSON e schede. Aggiungi `central_statuses:`, riavvia Core e registra la risorsa mostrata.

## Português

Instale a aplicação com o botão acima. Escolha um cálculo e adicione entidades, atributos ou outros estados. Deixe a saída vazia para um resultado virtual. Pode associar uma entidade existente ou criar um auxiliar booleano, numérico ou de texto. Nas definições encontra idioma, cópias JSON e cartões. Adicione `central_statuses:`, reinicie o Core e registe o recurso mostrado.
