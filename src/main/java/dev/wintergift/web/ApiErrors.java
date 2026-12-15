package dev.wintergift.web;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.server.ResponseStatusException;

@RestControllerAdvice
class ApiErrors {
    private static final Logger log = LoggerFactory.getLogger(ApiErrors.class);

    record Failure(int code, String message) {}

    @ExceptionHandler(Exception.class)
    ResponseEntity<Failure> handle(Exception ex) {
        Failure failure = switch (ex) {
            case MethodArgumentNotValidException e ->
                new Failure(400, e.getBindingResult().getAllErrors().getFirst().getDefaultMessage());
            case HttpMessageNotReadableException ignored -> new Failure(400, "请检查提交的数据格式");
            case MaxUploadSizeExceededException ignored -> new Failure(413, "单张照片大小不能超过 5MB");
            case MultipartException ignored -> new Failure(400, "请重新选择文件");
            case ResponseStatusException e -> new Failure(e.getStatusCode().value(), e.getReason());
            case ErrorResponse e -> new Failure(e.getStatusCode().value(),
                    e.getStatusCode().equals(HttpStatus.NOT_FOUND) ? "内容不存在" : "请求格式或方法有误");
            default -> {
                log.error("Unhandled request error", ex);
                yield new Failure(500, "服务暂时不可用，请稍后重试");
            }
        };
        return ResponseEntity.status(failure.code()).body(failure);
    }
}
