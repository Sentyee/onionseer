package io.github.sentyee.despensa.inventory.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.sentyee.despensa.households.api.HouseholdResponse;
import io.github.sentyee.despensa.support.InventoryTestSupport;
import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

class InventoryProductIntegrationTest extends InventoryTestSupport {

  @Test
  void upsertProductIsIdempotentAndDeleteIsLogical() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    UUID productId = UUID.randomUUID();

    Map<String, Object> body = productBody("  Leche entera  ");
    body.put("defaultUnit", "L");
    body.put("barcode", " 8410000112233 ");
    body.put("isPriority", true);
    body.put("minQuantity", new BigDecimal("2.000"));

    MvcResult createdResult =
        putJson(productsUrl(casa.id(), productId), ana, body)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").value(productId.toString()))
            .andExpect(jsonPath("$.name").value("Leche entera"))
            .andExpect(jsonPath("$.barcode").value("8410000112233"))
            .andExpect(jsonPath("$.defaultUnit").value("L"))
            .andExpect(jsonPath("$.isPriority").value(true))
            .andExpect(jsonPath("$.minQuantity").value(2))
            .andReturn();
    ProductResponse created = parse(createdResult, ProductResponse.class);
    assertThat(created.createdAt()).isNotNull();
    assertThat(created.updatedAt()).isNotNull();

    // El listado lo devuelve y el filtro q busca por nombre sin distinguir mayúsculas.
    mockMvc
        .perform(
            get(productsUrl(casa.id()))
                .param("q", "LECHE")
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(1))
        .andExpect(jsonPath("$.content[0].id").value(productId.toString()));
    mockMvc
        .perform(
            get(productsUrl(casa.id()))
                .param("q", "mantequilla")
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(0));

    // Un segundo PUT con el mismo UUID actualiza en lugar de duplicar.
    Map<String, Object> update = productBody("Leche");
    update.put("defaultUnit", "L");
    putJson(productsUrl(casa.id(), productId), ana, update).andExpect(status().isOk());
    mockMvc
        .perform(get(productsUrl(casa.id())).header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(1))
        .andExpect(jsonPath("$.content[0].name").value("Leche"))
        .andExpect(jsonPath("$.content[0].isPriority").value(false));

    // Borrado lógico: desaparece del listado pero la fila sigue con deleted_at.
    mockMvc
        .perform(
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(
                    productsUrl(casa.id(), productId))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
    mockMvc
        .perform(get(productsUrl(casa.id())).header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(0));
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from products where id = ? and deleted_at is not null",
                Integer.class,
                productId))
        .isEqualTo(1);

    // Un PUT posterior sobre un recurso borrado no lo resucita.
    putJson(productsUrl(casa.id(), productId), ana, update).andExpect(status().isNotFound());
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from products where id = ? and deleted_at is not null",
                Integer.class,
                productId))
        .isEqualTo(1);
  }

  @Test
  void productValidationRejectsInvalidData() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");

    Map<String, Object> blankName = productBody("   ");
    putJson(productsUrl(casa.id(), UUID.randomUUID()), ana, blankName)
        .andExpect(status().isBadRequest());

    Map<String, Object> missingUnit = productBody("Arroz");
    missingUnit.remove("defaultUnit");
    putJson(productsUrl(casa.id(), UUID.randomUUID()), ana, missingUnit)
        .andExpect(status().isBadRequest());

    Map<String, Object> unknownUnit = productBody("Arroz");
    unknownUnit.put("defaultUnit", "CUP");
    putJson(productsUrl(casa.id(), UUID.randomUUID()), ana, unknownUnit)
        .andExpect(status().isBadRequest());

    Map<String, Object> priorityWithoutMin = productBody("Arroz");
    priorityWithoutMin.put("isPriority", true);
    putJson(productsUrl(casa.id(), UUID.randomUUID()), ana, priorityWithoutMin)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.detail").isNotEmpty());

    Map<String, Object> zeroMin = productBody("Arroz");
    zeroMin.put("minQuantity", 0);
    putJson(productsUrl(casa.id(), UUID.randomUUID()), ana, zeroMin)
        .andExpect(status().isBadRequest());

    Map<String, Object> longBarcode = productBody("Arroz");
    longBarcode.put("barcode", "x".repeat(65));
    putJson(productsUrl(casa.id(), UUID.randomUUID()), ana, longBarcode)
        .andExpect(status().isBadRequest());

    Map<String, Object> unknownCatalogFood = productBody("Arroz");
    unknownCatalogFood.put("catalogFoodId", UUID.randomUUID());
    putJson(productsUrl(casa.id(), UUID.randomUUID()), ana, unknownCatalogFood)
        .andExpect(status().isBadRequest());

    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from products where household_id = ?", Integer.class, casa.id()))
        .isZero();
  }

  @Test
  void productWithActiveItemsCannotBeDeleted() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    ProductResponse product = createProduct(ana, casa.id(), "Arroz");
    InventoryItemResponse item = createIngredientItem(ana, casa.id(), product.id(), "2", "PANTRY");

    // Con un lote activo el borrado del producto se rechaza con 409.
    mockMvc
        .perform(
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(
                    productsUrl(casa.id(), product.id()))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.detail").isNotEmpty());

    mockMvc
        .perform(
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(
                    itemsUrl(casa.id(), item.id()))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());

    mockMvc
        .perform(
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(
                    productsUrl(casa.id(), product.id()))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
  }

  @Test
  void productFromAnotherHouseholdIsNotFoundAndMemberCanManageInventory() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casaAna = createHousehold(ana, "Casa de Ana");
    ProductResponse product = createProduct(ana, casaAna.id(), "Arroz");
    UserSession beto = registerUser();
    HouseholdResponse casaBeto = createHousehold(beto, "Casa de Beto");

    // Beto no pertenece al hogar de Ana: 404 en lugar de 403.
    mockMvc
        .perform(get(productsUrl(casaAna.id())).header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNotFound());
    putJson(productsUrl(casaAna.id(), UUID.randomUUID()), beto, productBody("Robado"))
        .andExpect(status().isNotFound());
    putJson(productsUrl(casaAna.id(), product.id()), beto, productBody("Robado"))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(
                    productsUrl(casaAna.id(), product.id()))
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNotFound());

    // Un MEMBER del hogar sí puede gestionar el inventario.
    addMember(ana, casaAna.id(), beto);
    MvcResult created =
        putJson(productsUrl(casaAna.id(), UUID.randomUUID()), beto, productBody("Pasta"))
            .andExpect(status().isOk())
            .andReturn();
    ProductResponse pasta = parse(created, ProductResponse.class);
    mockMvc
        .perform(get(productsUrl(casaAna.id())).header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(2));
    mockMvc
        .perform(
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(
                    productsUrl(casaAna.id(), pasta.id()))
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNoContent());
  }

  @Test
  void foodGroupIsOptionalValidatedAndDerivedFromCatalogFood() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    UUID withGroup = UUID.randomUUID();

    Map<String, Object> body = productBody("Yogur natural");
    body.put("foodGroup", "LACTEO");
    putJson(productsUrl(casa.id(), withGroup), ana, body)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.foodGroup").value("LACTEO"));
    assertThat(
            jdbcTemplate.queryForObject(
                "select food_group from products where id = ?", String.class, withGroup))
        .isEqualTo("LACTEO");

    Map<String, Object> invalidGroup = productBody("Yogur raro");
    invalidGroup.put("foodGroup", "INVENTADO");
    putJson(productsUrl(casa.id(), UUID.randomUUID()), ana, invalidGroup)
        .andExpect(status().isBadRequest());

    // Con alimento del catálogo el grupo se deriva de él.
    UUID lecheId = UUID.fromString("00000000-0000-4000-8000-000000000133");
    UUID derivedId = UUID.randomUUID();
    Map<String, Object> derived = productBody("Leche");
    derived.put("catalogFoodId", lecheId);
    derived.put("defaultUnit", "L");
    putJson(productsUrl(casa.id(), derivedId), ana, derived)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.catalogFoodId").value(lecheId.toString()))
        .andExpect(jsonPath("$.foodGroup").value("LACTEO"));

    // Un grupo explícito que no coincide con el del alimento se rechaza.
    Map<String, Object> mismatch = productBody("Leche");
    mismatch.put("catalogFoodId", lecheId);
    mismatch.put("foodGroup", "FRUTA");
    mismatch.put("defaultUnit", "L");
    putJson(productsUrl(casa.id(), UUID.randomUUID()), ana, mismatch)
        .andExpect(status().isBadRequest());
  }
}
