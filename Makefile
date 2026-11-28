MOBILE_DIR := mobile

.PHONY: start-mobile start-mobile-prod update-dev update-prod build-android build-ios build-android-dev build-android-prod build-ios-dev build-ios-prod

start-mobile:
	cd $(MOBILE_DIR) && set -a && . ./.env.local && set +a && npm run start -- --tunnel

start-mobile-prod:
	cd $(MOBILE_DIR) && set -a && . ./.env.prod && set +a && npm run start -- --tunnel

update-preview:
	cd $(MOBILE_DIR) && set -a && . ./.env.local && set +a && npx eas-cli update --branch preview --environment preview --message "Preview update"

update-prod:
	cd $(MOBILE_DIR) && set -a && . ./.env.prod && set +a && npx eas-cli update --branch production --environment production --message "Production update"

build-android:
	cd $(MOBILE_DIR) && npx eas-cli build --platform android --profile preview

build-ios:
	cd $(MOBILE_DIR) && npx eas-cli build --platform ios --profile preview

build-android-dev:
	cd $(MOBILE_DIR) && set -a && . ./.env.local && set +a && npx eas-cli build --platform android --profile development

build-android-prod:
	cd $(MOBILE_DIR) && set -a && . ./.env.prod && set +a && npx eas-cli build --platform android --profile production-apk


build-ios-dev:
	cd $(MOBILE_DIR) && set -a && . ./.env.local && set +a && npx eas-cli build --platform ios --profile development

build-ios-prod:
	cd $(MOBILE_DIR) && set -a && . ./.env.prod && set +a && npx eas-cli build --platform ios --profile production
