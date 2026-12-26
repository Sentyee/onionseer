package io.github.sentyee.despensa;

import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition;
import org.junit.jupiter.api.Test;

class ArchitectureTest {

  @Test
  void applicationClassLivesInBasePackage() {
    ArchRuleDefinition.classes()
        .that()
        .haveSimpleName("DespensaApplication")
        .should()
        .resideInAPackage("io.github.sentyee.despensa")
        .check(new ClassFileImporter().importPackages("io.github.sentyee.despensa"));
  }

  @Test
  void inventoryDoesNotAccessCatalogRepositoriesDirectly() {
    ArchRuleDefinition.noClasses()
        .that()
        .resideInAPackage("..inventory..")
        .should()
        .dependOnClassesThat()
        .resideInAPackage("..catalog.repository..")
        .check(new ClassFileImporter().importPackages("io.github.sentyee.despensa"));
  }

  @Test
  void notificationsDoesNotAccessOtherModulesRepositoriesDirectly() {
    ArchRuleDefinition.noClasses()
        .that()
        .resideInAPackage("..notifications..")
        .should()
        .dependOnClassesThat()
        .resideInAnyPackage(
            "..auth.repository..",
            "..households.repository..",
            "..catalog.repository..",
            "..inventory.repository..",
            "..users.repository..")
        .check(new ClassFileImporter().importPackages("io.github.sentyee.despensa"));
  }

  @Test
  void shoppingDoesNotAccessOtherModulesRepositoriesDirectly() {
    ArchRuleDefinition.noClasses()
        .that()
        .resideInAPackage("..shopping..")
        .should()
        .dependOnClassesThat()
        .resideInAnyPackage(
            "..auth.repository..",
            "..households.repository..",
            "..catalog.repository..",
            "..inventory.repository..",
            "..notifications.repository..",
            "..sync.repository..",
            "..users.repository..")
        .check(new ClassFileImporter().importPackages("io.github.sentyee.despensa"));
  }

  @Test
  void inventoryDoesNotAccessShoppingRepositoriesDirectly() {
    ArchRuleDefinition.noClasses()
        .that()
        .resideInAPackage("..inventory..")
        .should()
        .dependOnClassesThat()
        .resideInAPackage("..shopping.repository..")
        .check(new ClassFileImporter().importPackages("io.github.sentyee.despensa"));
  }

  @Test
  void nutritionDoesNotAccessOtherModulesRepositoriesDirectly() {
    ArchRuleDefinition.noClasses()
        .that()
        .resideInAPackage("..nutrition..")
        .should()
        .dependOnClassesThat()
        .resideInAnyPackage(
            "..auth.repository..",
            "..households.repository..",
            "..catalog.repository..",
            "..inventory.repository..",
            "..shopping.repository..",
            "..notifications.repository..",
            "..sync.repository..",
            "..users.repository..")
        .check(new ClassFileImporter().importPackages("io.github.sentyee.despensa"));
  }

  @Test
  void receiptsDoesNotAccessOtherModulesRepositoriesDirectly() {
    ArchRuleDefinition.noClasses()
        .that()
        .resideInAPackage("..receipts..")
        .should()
        .dependOnClassesThat()
        .resideInAnyPackage(
            "..auth.repository..",
            "..households.repository..",
            "..catalog.repository..",
            "..inventory.repository..",
            "..shopping.repository..",
            "..notifications.repository..",
            "..sync.repository..",
            "..users.repository..",
            "..prices.repository..")
        .check(new ClassFileImporter().importPackages("io.github.sentyee.despensa"));
  }

  @Test
  void statsDoesNotAccessOtherModulesRepositoriesDirectly() {
    ArchRuleDefinition.noClasses()
        .that()
        .resideInAPackage("..stats..")
        .should()
        .dependOnClassesThat()
        .resideInAnyPackage(
            "..auth.repository..",
            "..households.repository..",
            "..catalog.repository..",
            "..inventory.repository..",
            "..shopping.repository..",
            "..notifications.repository..",
            "..sync.repository..",
            "..users.repository..",
            "..prices.repository..",
            "..receipts.repository..",
            "..prices..")
        .check(new ClassFileImporter().importPackages("io.github.sentyee.despensa"));
  }

  @Test
  void pricesDoesNotAccessOtherModulesRepositoriesDirectly() {
    ArchRuleDefinition.noClasses()
        .that()
        .resideInAPackage("..prices..")
        .should()
        .dependOnClassesThat()
        .resideInAnyPackage(
            "..auth.repository..",
            "..households.repository..",
            "..catalog.repository..",
            "..inventory.repository..",
            "..shopping.repository..",
            "..notifications.repository..",
            "..sync.repository..",
            "..users.repository..",
            "..receipts..")
        .check(new ClassFileImporter().importPackages("io.github.sentyee.despensa"));
  }
}
