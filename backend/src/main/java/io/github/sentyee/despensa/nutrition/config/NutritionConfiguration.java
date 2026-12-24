package io.github.sentyee.despensa.nutrition.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

/** Habilita las propiedades de nutrición (`nutrition.*`) con validación al arrancar. */
@Configuration
@EnableConfigurationProperties(NutritionProperties.class)
public class NutritionConfiguration {}
