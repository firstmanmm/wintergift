ARG JAR_STAGE=build
FROM maven:3.9-eclipse-temurin-21-alpine AS build
WORKDIR /build
COPY pom.xml ./
COPY src/ src/
RUN --mount=type=cache,target=/root/.m2/repository mvn -B -ntp clean package

# BuildKit skips the unused stage. The default path compiles and tests the source.
FROM scratch AS prebuilt
COPY target/wintergift.jar /build/target/wintergift.jar

FROM ${JAR_STAGE} AS artifact
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
RUN addgroup -S -g 10001 wintergift && adduser -S -u 10001 -G wintergift wintergift \
    && mkdir -p data/uploads && chown wintergift:wintergift data/uploads
COPY --from=artifact /build/target/wintergift.jar app.jar
USER 10001:10001
ENV UPLOAD_DIR=/app/data/uploads
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=4s --start-period=40s --retries=5 \
    CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
ENTRYPOINT ["java", "-Djava.awt.headless=true", "-jar", "/app/app.jar"]
